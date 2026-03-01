#!/usr/bin/env python3
"""
Telegram Clone Server
Run: pip install flask flask-socketio flask-cors bcrypt
Then: python server.py
"""

from flask import Flask, request, jsonify, send_from_directory
from flask_socketio import SocketIO, emit, join_room, leave_room
from flask_cors import CORS
import bcrypt
import json
import os
import re
import uuid
import random
import base64
from datetime import datetime
from werkzeug.utils import secure_filename

app = Flask(__name__, static_folder='.')
app.config['SECRET_KEY'] = 'telegram_clone_secret_key_2024'
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50MB max file size
app.config['UPLOAD_FOLDER'] = 'uploads'

CORS(app, origins="*")
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

# Create uploads directory
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

# In-memory storage
users = {}
sessions = {}
messages = {}
chats = {}
user_chats = {}
online_users = {}

AVATAR_COLORS = [
    '#6c5ce7', '#00b894', '#0984e3', '#e17055', '#fd79a8', '#fdcb6e',
    '#a29bfe', '#55efc4', '#e84393', '#00cec9', '#fab1a0', '#74b9ff',
    '#9c88ff', '#4cd137', '#ffc048', '#ff6b81', '#7bed9f', '#70a1ff'
]

ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'webm', 'mov', 'avi', 'pdf', 'doc', 'docx', 'txt', 'zip', 'rar', 'mp3', 'wav', 'ogg'}

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def generate_token():
    return str(uuid.uuid4())

def generate_id():
    return str(uuid.uuid4())[:12]

def get_user_from_token(token):
    username = sessions.get(token)
    if username:
        return users.get(username)
    return None

def get_or_create_dm(user1, user2):
    for chat_id, chat in chats.items():
        if chat['type'] == 'dm':
            if set(chat['members']) == {user1, user2}:
                return chat_id

    chat_id = generate_id()
    chats[chat_id] = {
        'id': chat_id,
        'type': 'dm',
        'members': [user1, user2],
        'name': None,
        'created_at': datetime.now().isoformat()
    }
    messages[chat_id] = []

    for u in [user1, user2]:
        if u not in user_chats:
            user_chats[u] = []
        if chat_id not in user_chats[u]:
            user_chats[u].append(chat_id)

    return chat_id

def format_chat_for_user(chat_id, username):
    chat = chats.get(chat_id)
    if not chat:
        return None

    chat_msgs = messages.get(chat_id, [])
    # Filter out messages deleted for this user
    visible_msgs = [m for m in chat_msgs if username not in m.get('deleted_for', [])]
    last_msg = visible_msgs[-1] if visible_msgs else None

    if chat['type'] == 'dm':
        other = [m for m in chat['members'] if m != username]
        other_name = other[0] if other else 'Unknown'
        other_user = users.get(other_name, {})
        return {
            'id': chat_id,
            'type': 'dm',
            'name': other_user.get('display_name', other_name),
            'username': other_name,
            'avatar_color': other_user.get('avatar_color', '#6c5ce7'),
            'online': other_name in online_users,
            'last_message': last_msg,
            'unread': 0,
            'members': chat['members']
        }
    else:
        return {
            'id': chat_id,
            'type': 'group',
            'name': chat['name'],
            'avatar_color': chat.get('avatar_color', '#00b894'),
            'last_message': last_msg,
            'unread': 0,
            'members': chat['members'],
            'created_by': chat.get('created_by')
        }

# ─── REST API ───

@app.route('/')
def index():
    return send_from_directory('.', 'index.html')

@app.route('/<path:filename>')
def static_files(filename):
    return send_from_directory('.', filename)

@app.route('/uploads/<path:filename>')
def uploaded_files(filename):
    return send_from_directory(app.config['UPLOAD_FOLDER'], filename)

@app.route('/api/register', methods=['POST'])
def register():
    data = request.json
    username = data.get('username', '').strip().lower()
    password = data.get('password', '')
    display_name = data.get('display_name', '').strip()
    phone = data.get('phone', '').strip()

    if not username or not password or not display_name:
        return jsonify({'error': 'Заполните все обязательные поля'}), 400
    if len(username) < 3:
        return jsonify({'error': 'Имя пользователя минимум 3 символа'}), 400
    if len(password) < 6:
        return jsonify({'error': 'Пароль минимум 6 символов'}), 400
    if username in users:
        return jsonify({'error': 'Пользователь уже существует'}), 409
    if not re.match(r'^[a-z0-9_]+$', username):
        return jsonify({'error': 'Имя пользователя: только a-z, 0-9, _'}), 400

    password_hash = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()

    users[username] = {
        'id': generate_id(),
        'username': username,
        'display_name': display_name,
        'phone': phone,
        'password_hash': password_hash,
        'avatar_color': random.choice(AVATAR_COLORS),
        'bio': '',
        'online': False,
        'last_seen': datetime.now().isoformat(),
        'created_at': datetime.now().isoformat()
    }
    user_chats[username] = []

    token = generate_token()
    sessions[token] = username

    user_data = {k: v for k, v in users[username].items() if k != 'password_hash'}
    return jsonify({'token': token, 'user': user_data}), 201

@app.route('/api/login', methods=['POST'])
def login():
    data = request.json
    username = data.get('username', '').strip().lower()
    password = data.get('password', '')

    if not username or not password:
        return jsonify({'error': 'Введите логин и пароль'}), 400

    user = users.get(username)
    if not user:
        return jsonify({'error': 'Пользователь не найден'}), 404

    if not bcrypt.checkpw(password.encode(), user['password_hash'].encode()):
        return jsonify({'error': 'Неверный пароль'}), 401

    token = generate_token()
    sessions[token] = username

    user_data = {k: v for k, v in user.items() if k != 'password_hash'}
    return jsonify({'token': token, 'user': user_data}), 200

@app.route('/api/me', methods=['GET'])
def get_me():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    user = get_user_from_token(token)
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
    return jsonify({k: v for k, v in user.items() if k != 'password_hash'})

@app.route('/api/users/search', methods=['GET'])
def search_users():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    current = get_user_from_token(token)
    if not current:
        return jsonify({'error': 'Unauthorized'}), 401

    q = request.args.get('q', '').strip().lower()
    if len(q) < 1:
        return jsonify([])

    results = []
    for uname, u in users.items():
        if uname == current['username']:
            continue
        if q in uname or q in u['display_name'].lower():
            results.append({
                'username': uname,
                'display_name': u['display_name'],
                'avatar_color': u['avatar_color'],
                'online': uname in online_users,
                'bio': u.get('bio', '')
            })
    return jsonify(results[:20])

@app.route('/api/chats', methods=['GET'])
def get_chats():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    current = get_user_from_token(token)
    if not current:
        return jsonify({'error': 'Unauthorized'}), 401

    uname = current['username']
    result = []
    for cid in user_chats.get(uname, []):
        cd = format_chat_for_user(cid, uname)
        if cd:
            result.append(cd)

    result.sort(key=lambda x: x['last_message']['timestamp'] if x.get('last_message') else '0', reverse=True)
    return jsonify(result)

@app.route('/api/chats/<chat_id>/messages', methods=['GET'])
def get_messages(chat_id):
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    current = get_user_from_token(token)
    if not current:
        return jsonify({'error': 'Unauthorized'}), 401

    chat = chats.get(chat_id)
    if not chat or current['username'] not in chat['members']:
        return jsonify({'error': 'Not found'}), 404

    # Filter out messages deleted for this user
    all_msgs = messages.get(chat_id, [])
    visible_msgs = [m for m in all_msgs if current['username'] not in m.get('deleted_for', [])]
    
    return jsonify(visible_msgs)

@app.route('/api/chats/dm/<username>', methods=['POST'])
def create_or_get_dm(username):
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    current = get_user_from_token(token)
    if not current:
        return jsonify({'error': 'Unauthorized'}), 401

    if username not in users:
        return jsonify({'error': 'Пользователь не найден'}), 404

    chat_id = get_or_create_dm(current['username'], username)
    return jsonify(format_chat_for_user(chat_id, current['username']))

@app.route('/api/profile', methods=['PUT'])
def update_profile():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    current = get_user_from_token(token)
    if not current:
        return jsonify({'error': 'Unauthorized'}), 401

    data = request.json
    uname = current['username']

    if data.get('display_name', '').strip():
        users[uname]['display_name'] = data['display_name'].strip()
    if 'bio' in data:
        users[uname]['bio'] = data['bio'].strip()
    if 'phone' in data:
        users[uname]['phone'] = data['phone'].strip()

    return jsonify({k: v for k, v in users[uname].items() if k != 'password_hash'})

@app.route('/api/upload', methods=['POST'])
def upload_file():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    current = get_user_from_token(token)
    if not current:
        return jsonify({'error': 'Unauthorized'}), 401

    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400

    file = request.files['file']
    file_type = request.form.get('type', 'file')

    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400

    # Generate unique filename
    ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else 'bin'
    if file_type == 'voice' and ext not in ['webm', 'ogg', 'mp3', 'wav']:
        ext = 'webm'
    
    unique_filename = f"{generate_id()}_{int(datetime.now().timestamp())}.{ext}"
    filepath = os.path.join(app.config['UPLOAD_FOLDER'], unique_filename)
    
    file.save(filepath)
    
    file_url = f"/uploads/{unique_filename}"
    
    return jsonify({
        'url': file_url,
        'filename': file.filename,
        'type': file_type
    })

# ─── WebSocket Events ───

@socketio.on('connect')
def on_connect():
    print(f'[+] Connected: {request.sid}')

@socketio.on('authenticate')
def on_authenticate(data):
    token = data.get('token')
    user = get_user_from_token(token)
    if not user:
        emit('error', {'message': 'Invalid token'})
        return

    uname = user['username']
    online_users[uname] = request.sid
    users[uname]['online'] = True
    users[uname]['last_seen'] = datetime.now().isoformat()

    for cid in user_chats.get(uname, []):
        join_room(cid)

    emit('authenticated', {'status': 'ok', 'username': uname})
    emit('user_online', {'username': uname}, broadcast=True, include_self=False)

@socketio.on('disconnect')
def on_disconnect():
    dc_user = None
    for uname, sid in list(online_users.items()):
        if sid == request.sid:
            dc_user = uname
            del online_users[uname]
            if uname in users:
                users[uname]['online'] = False
                users[uname]['last_seen'] = datetime.now().isoformat()
            break

    if dc_user:
        emit('user_offline', {'username': dc_user}, broadcast=True)
    print(f'[-] Disconnected: {request.sid}')

@socketio.on('send_message')
def on_send_message(data):
    token = data.get('token')
    current = get_user_from_token(token)
    if not current:
        return

    chat_id = data.get('chat_id')
    text = data.get('text', '').strip()
    msg_type = data.get('type', 'text')
    reply_to = data.get('reply_to')
    file_url = data.get('file_url')
    file_name = data.get('file_name')
    file_size = data.get('file_size')
    duration = data.get('duration')

    if not chat_id:
        return
    
    # For non-text messages, text can be empty
    if msg_type == 'text' and not text:
        return

    chat = chats.get(chat_id)
    if not chat or current['username'] not in chat['members']:
        return

    message = {
        'id': generate_id(),
        'chat_id': chat_id,
        'sender': current['username'],
        'sender_name': current['display_name'],
        'sender_color': current['avatar_color'],
        'text': text,
        'type': msg_type,
        'timestamp': datetime.now().isoformat(),
        'read': False,
        'reply_to': reply_to,
        'deleted_for': []
    }

    # Add file data if present
    if file_url:
        message['file_url'] = file_url
    if file_name:
        message['file_name'] = file_name
    if file_size:
        message['file_size'] = file_size
    if duration:
        message['duration'] = duration

    if chat_id not in messages:
        messages[chat_id] = []
    messages[chat_id].append(message)

    # Make sure all members are in the room and have this chat
    for member in chat['members']:
        if member not in user_chats:
            user_chats[member] = []
        if chat_id not in user_chats[member]:
            user_chats[member].append(chat_id)

        # If the member is online, join them to the room and notify about new chat
        if member in online_users:
            member_sid = online_users[member]
            join_room(chat_id, sid=member_sid)

            # Send chat_updated event so the chat appears in their list
            if member != current['username']:
                chat_data = format_chat_for_user(chat_id, member)
                emit('chat_updated', chat_data, room=member_sid)

    # Emit message to everyone in the room
    emit('new_message', message, room=chat_id)

@socketio.on('typing')
def on_typing(data):
    token = data.get('token')
    current = get_user_from_token(token)
    if not current:
        return

    chat_id = data.get('chat_id')
    is_typing = data.get('typing', False)

    emit('user_typing', {
        'username': current['username'],
        'display_name': current['display_name'],
        'chat_id': chat_id,
        'typing': is_typing
    }, room=chat_id, include_self=False)

@socketio.on('join_chat')
def on_join_chat(data):
    token = data.get('token')
    current = get_user_from_token(token)
    if not current:
        return

    chat_id = data.get('chat_id')
    chat = chats.get(chat_id)
    if chat and current['username'] in chat['members']:
        join_room(chat_id)

@socketio.on('read_messages')
def on_read_messages(data):
    token = data.get('token')
    current = get_user_from_token(token)
    if not current:
        return

    chat_id = data.get('chat_id')
    # Mark messages as read
    for msg in messages.get(chat_id, []):
        if msg['sender'] != current['username']:
            msg['read'] = True

    emit('messages_read', {
        'chat_id': chat_id,
        'reader': current['username']
    }, room=chat_id, include_self=False)

@socketio.on('create_group')
def on_create_group(data):
    token = data.get('token')
    current = get_user_from_token(token)
    if not current:
        return

    name = data.get('name', '').strip()
    member_usernames = data.get('members', [])

    if not name:
        return

    members = [current['username']] + [m for m in member_usernames if m in users and m != current['username']]

    chat_id = generate_id()
    chats[chat_id] = {
        'id': chat_id,
        'type': 'group',
        'name': name,
        'members': members,
        'avatar_color': random.choice(AVATAR_COLORS),
        'created_by': current['username'],
        'created_at': datetime.now().isoformat()
    }
    messages[chat_id] = []

    for member in members:
        if member not in user_chats:
            user_chats[member] = []
        user_chats[member].append(chat_id)

        if member in online_users:
            join_room(chat_id, sid=online_users[member])
            chat_data = format_chat_for_user(chat_id, member)
            emit('new_chat', chat_data, room=online_users[member])

@socketio.on('delete_message')
def on_delete_message(data):
    token = data.get('token')
    current = get_user_from_token(token)
    if not current:
        return

    chat_id = data.get('chat_id')
    message_id = data.get('message_id')
    delete_for = data.get('delete_for', 'me')  # 'me' or 'all'

    if chat_id not in messages:
        return

    for msg in messages[chat_id]:
        if msg['id'] == message_id:
            if delete_for == 'all' and msg['sender'] == current['username']:
                # Delete for everyone
                messages[chat_id] = [m for m in messages[chat_id] if m['id'] != message_id]
                emit('message_deleted', {
                    'chat_id': chat_id,
                    'message_id': message_id,
                    'delete_for': 'all'
                }, room=chat_id)
            else:
                # Delete only for current user
                if 'deleted_for' not in msg:
                    msg['deleted_for'] = []
                if current['username'] not in msg['deleted_for']:
                    msg['deleted_for'].append(current['username'])
                emit('message_deleted', {
                    'chat_id': chat_id,
                    'message_id': message_id,
                    'delete_for': current['username']
                }, room=request.sid)
            break

if __name__ == '__main__':
    print("=" * 55)
    print("  Telegram Clone Server")
    print("  http://localhost:5000")
    print("=" * 55)
    print("\nУстановите зависимости:")
    print("  pip install flask flask-socketio flask-cors bcrypt")
    print("\nЗапуск:")
    print("  python server.py")
    print()
    socketio.run(app, host='0.0.0.0', port=5000, debug=True, allow_unsafe_werkzeug=True)
