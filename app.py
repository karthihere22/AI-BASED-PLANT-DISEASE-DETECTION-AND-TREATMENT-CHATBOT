"""
LeafAI Pro v4 — Full Featured + Authentication
Username/Password Login & Register
Stores users in SQLite DB + JSON file
"""

import json, csv, os, uuid, re, requests, sqlite3, hashlib, secrets
from datetime import datetime, timedelta
from functools import wraps
from flask import (Flask, request, jsonify, render_template,
                   redirect, url_for, session, flash, g)
from flask_cors import CORS

app = Flask(__name__)
CORS(app, origins="*")

# ── SECRET KEY (change this to something random!) ──
app.secret_key = "leafai-secret-key-change-this-2026"
app.permanent_session_lifetime = timedelta(days=7)

# ── YOUR OPENROUTER API KEY ──
OPENROUTER_API_KEY = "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"

URL = "https://openrouter.ai/api/v1/chat/completions"
HDR = {
    "Authorization": f"Bearer {OPENROUTER_API_KEY}",
    "Content-Type":  "application/json",
    "HTTP-Referer":  "http://localhost:5000",
    "X-Title":       "LeafAI Pro"
}
VISION = "openrouter/auto"
CHAT   = "openrouter/auto"

LANGS = {
    "en":"English","ta":"Tamil","hi":"Hindi","te":"Telugu",
    "kn":"Kannada","ml":"Malayalam","mr":"Marathi","bn":"Bengali",
    "zh":"Chinese","es":"Spanish","fr":"French","ar":"Arabic"
}

# ── DATA DIRECTORIES ──
DATA_DIR      = os.path.join(os.path.dirname(__file__), "data")
DB_PATH       = os.path.join(DATA_DIR, "leafai.db")
USERS_JSON    = os.path.join(DATA_DIR, "users.json")
CONTACTS_JSON = os.path.join(DATA_DIR, "contacts.json")
CONTACTS_CSV  = os.path.join(DATA_DIR, "contacts.csv")
CONTACTS_TXT  = os.path.join(DATA_DIR, "contacts_log.txt")
os.makedirs(DATA_DIR, exist_ok=True)

CSV_HEADERS = ["ticket_id","timestamp","name","phone","email","location",
               "issue_type","priority","subject","message","plant","source","rating","status"]


# ══════════════════════════════════════════
# DATABASE SETUP
# ══════════════════════════════════════════
def get_db():
    db = getattr(g, '_database', None)
    if db is None:
        db = g._database = sqlite3.connect(DB_PATH)
        db.row_factory = sqlite3.Row
    return db

@app.teardown_appcontext
def close_db(error):
    db = getattr(g, '_database', None)
    if db is not None:
        db.close()

def init_db():
    with app.app_context():
        db = get_db()
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id     TEXT    UNIQUE NOT NULL,
                username    TEXT    UNIQUE NOT NULL,
                email       TEXT    UNIQUE NOT NULL,
                phone       TEXT,
                first_name  TEXT,
                last_name   TEXT,
                password_hash TEXT  NOT NULL,
                created_at  TEXT    NOT NULL,
                last_login  TEXT,
                is_active   INTEGER DEFAULT 1,
                scan_count  INTEGER DEFAULT 0,
                chat_count  INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS sessions (
                session_token TEXT PRIMARY KEY,
                user_id       TEXT NOT NULL,
                created_at    TEXT NOT NULL,
                expires_at    TEXT NOT NULL
            );
        """)
        db.commit()
    print("✅ Database initialized")

init_db()


# ══════════════════════════════════════════
# AUTH HELPERS
# ══════════════════════════════════════════
def hash_password(password: str) -> str:
    salt = "leafai_salt_2026"
    return hashlib.sha256((password + salt).encode()).hexdigest()

def verify_password(password: str, hashed: str) -> bool:
    return hash_password(password) == hashed

def save_user_json(user_data: dict):
    """Save user to JSON file as backup"""
    users = []
    if os.path.exists(USERS_JSON):
        try:
            with open(USERS_JSON, "r", encoding="utf-8") as f:
                users = json.load(f)
        except Exception:
            users = []
    # Remove password hash before saving to JSON for readability
    safe = {k: v for k, v in user_data.items() if k != "password_hash"}
    users.append(safe)
    with open(USERS_JSON, "w", encoding="utf-8") as f:
        json.dump(users, f, ensure_ascii=False, indent=2)

def login_required(f):
    """Decorator — redirects to login if not authenticated"""
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            if request.path.startswith('/api/'):
                return jsonify({"error": "Please login to access this feature."}), 401
            flash('Please login to access LeafAI Pro.', 'error')
            return redirect(url_for('auth_page'))
        return f(*args, **kwargs)
    return decorated

def get_current_user():
    if 'user_id' not in session:
        return None
    db = get_db()
    user = db.execute(
        "SELECT * FROM users WHERE user_id = ?", (session['user_id'],)
    ).fetchone()
    return dict(user) if user else None


# ══════════════════════════════════════════
# AUTH ROUTES
# ══════════════════════════════════════════
@app.route("/auth")
@app.route("/login")
def auth_page():
    if 'user_id' in session:
        return redirect(url_for('home'))
    tab = request.args.get('tab', 'login')
    return render_template("auth.html", active_tab=tab)

@app.route("/auth/register", methods=["POST"])
def auth_register():
    username  = request.form.get("username", "").strip().lower()
    email     = request.form.get("email", "").strip().lower()
    password  = request.form.get("password", "")
    confirm   = request.form.get("confirm_password", "")
    first_name= request.form.get("first_name", "").strip()
    last_name = request.form.get("last_name", "").strip()
    phone     = request.form.get("phone", "").strip()

    # Validations
    if not username or len(username) < 3:
        flash("Username must be at least 3 characters.", "error")
        return redirect(url_for("auth_page", tab="register"))

    if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", email):
        flash("Invalid email address.", "error")
        return redirect(url_for("auth_page", tab="register"))

    if len(password) < 6:
        flash("Password must be at least 6 characters.", "error")
        return redirect(url_for("auth_page", tab="register"))

    if password != confirm:
        flash("Passwords do not match.", "error")
        return redirect(url_for("auth_page", tab="register"))

    if not re.match(r"^[a-zA-Z0-9_]+$", username):
        flash("Username can only contain letters, numbers and underscores.", "error")
        return redirect(url_for("auth_page", tab="register"))

    db = get_db()

    # Check if username or email exists
    existing = db.execute(
        "SELECT id FROM users WHERE username=? OR email=?", (username, email)
    ).fetchone()
    if existing:
        flash("Username or email already exists. Please login.", "error")
        return redirect(url_for("auth_page", tab="register"))

    # Create user
    user_id   = str(uuid.uuid4())
    pw_hash   = hash_password(password)
    now       = datetime.now().isoformat()

    try:
        db.execute("""
            INSERT INTO users
            (user_id,username,email,phone,first_name,last_name,password_hash,created_at)
            VALUES (?,?,?,?,?,?,?,?)
        """, (user_id, username, email, phone, first_name, last_name, pw_hash, now))
        db.commit()

        # Save to JSON backup
        save_user_json({
            "user_id": user_id, "username": username, "email": email,
            "phone": phone, "first_name": first_name, "last_name": last_name,
            "created_at": now, "password_hash": pw_hash
        })

        # Auto login after register
        session.permanent = True
        session['user_id']   = user_id
        session['username']  = username
        session['full_name'] = f"{first_name} {last_name}".strip()

        print(f"[AUTH] New user registered: {username} ({email})")
        flash(f"Welcome to LeafAI Pro, {first_name}! 🌿", "success")
        return redirect(url_for("home"))

    except Exception as e:
        print(f"[ERROR] Register: {e}")
        flash("Registration failed. Please try again.", "error")
        return redirect(url_for("auth_page", tab="register"))


@app.route("/auth/login", methods=["POST"])
def auth_login():
    identifier = request.form.get("username", "").strip().lower()
    password   = request.form.get("password", "")
    remember   = request.form.get("remember", "0")

    if not identifier or not password:
        flash("Please enter username and password.", "error")
        return redirect(url_for("auth_page"))

    db = get_db()
    user = db.execute(
        "SELECT * FROM users WHERE (username=? OR email=?) AND is_active=1",
        (identifier, identifier)
    ).fetchone()

    if not user or not verify_password(password, user["password_hash"]):
        flash("Invalid username or password. Please try again.", "error")
        return redirect(url_for("auth_page"))

    # Update last login
    db.execute(
        "UPDATE users SET last_login=? WHERE user_id=?",
        (datetime.now().isoformat(), user["user_id"])
    )
    db.commit()

    # Set session
    if remember == "1":
        session.permanent = True
    session['user_id']   = user["user_id"]
    session['username']  = user["username"]
    full = f"{user['first_name'] or ''} {user['last_name'] or ''}".strip()
    session['full_name'] = full or user["username"]

    print(f"[AUTH] Login: {user['username']}")
    flash(f"Welcome back, {session['full_name']}! 🌿", "success")
    return redirect(url_for("home"))


@app.route("/auth/logout")
def auth_logout():
    username = session.get('username', 'User')
    session.clear()
    flash(f"Goodbye {username}! See you soon. 👋", "success")
    return redirect(url_for("auth_page"))


@app.route("/auth/check-username")
def check_username():
    u = request.args.get("u", "").strip().lower()
    if len(u) < 3:
        return jsonify({"taken": False})
    db = get_db()
    exists = db.execute("SELECT id FROM users WHERE username=?", (u,)).fetchone()
    return jsonify({"taken": bool(exists)})


@app.route("/auth/forgot")
def auth_forgot():
    flash("Password reset — please contact the admin at leafai@example.com", "error")
    return redirect(url_for("auth_page"))


# ══════════════════════════════════════════
# PAGE ROUTES (all protected)
# ══════════════════════════════════════════
@app.route("/")
@login_required
def home():
    user = get_current_user()
    return render_template("home.html", user=user)

@app.route("/scan")
@login_required
def scan():
    user = get_current_user()
    return render_template("scan.html", user=user)

@app.route("/result")
@login_required
def result():
    user = get_current_user()
    return render_template("result.html", user=user)

@app.route("/chat")
@login_required
def chat_pg():
    user = get_current_user()
    return render_template("chat.html", user=user)

@app.route("/history")
@login_required
def history():
    user = get_current_user()
    return render_template("history.html", user=user)

@app.route("/about")
@login_required
def about():
    user = get_current_user()
    return render_template("about.html", user=user)

@app.route("/contact")
@login_required
def contact_pg():
    user = get_current_user()
    return render_template("contact.html", user=user)

@app.route("/profile")
@login_required
def profile():
    user = get_current_user()
    return redirect(url_for('home'))


# ══════════════════════════════════════════
# CONTACT FILE HELPERS
# ══════════════════════════════════════════
def load_contacts():
    if not os.path.exists(CONTACTS_JSON):
        return []
    try:
        with open(CONTACTS_JSON, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []

def save_contact(contact):
    contacts = load_contacts()
    contacts.insert(0, contact)
    with open(CONTACTS_JSON, "w", encoding="utf-8") as f:
        json.dump(contacts, f, ensure_ascii=False, indent=2)
    file_exists = os.path.exists(CONTACTS_CSV)
    with open(CONTACTS_CSV, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_HEADERS, extrasaction="ignore")
        if not file_exists:
            writer.writeheader()
        writer.writerow({k: contact.get(k, "") for k in CSV_HEADERS})
    with open(CONTACTS_TXT, "a", encoding="utf-8") as f:
        f.write("="*60+"\n")
        f.write(f"Ticket  : {contact['ticket_id']}\n")
        f.write(f"Date    : {contact['timestamp']}\n")
        f.write(f"Name    : {contact['name']}\n")
        f.write(f"Phone   : {contact['phone']}\n")
        f.write(f"Email   : {contact['email']}\n")
        f.write(f"Subject : {contact['subject']}\n")
        f.write(f"Message :\n{contact['message']}\n")
        f.write("="*60+"\n\n")


# ══════════════════════════════════════════
# API ROUTES
# ══════════════════════════════════════════
@app.route("/api/contact", methods=["POST"])
@login_required
def contact_api():
    try:
        data = request.get_json()
        if not data:
            return jsonify({"error":"No data"}), 400
        required = ["name","email","issue_type","subject","message"]
        for field in required:
            if not str(data.get(field,"")).strip():
                return jsonify({"error":f"Missing: {field}"}), 400
        if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", data["email"]):
            return jsonify({"error":"Invalid email"}), 400
        if len(data["message"].strip()) < 10:
            return jsonify({"error":"Message too short"}), 400

        ticket_id = "LEAF-"+datetime.now().strftime("%Y%m%d")+"-"+str(uuid.uuid4())[:6].upper()
        contact = {
            "ticket_id": ticket_id, "timestamp": datetime.now().isoformat(),
            "name": data["name"].strip(), "phone": data.get("phone","").strip(),
            "email": data["email"].strip().lower(),
            "location": data.get("location","").strip(),
            "issue_type": data["issue_type"], "priority": data.get("priority","Medium"),
            "subject": data["subject"].strip(), "message": data["message"].strip(),
            "plant": data.get("plant","").strip(), "source": data.get("source",""),
            "rating": data.get("rating"), "status": "Open",
            "submitted_by": session.get("username","anonymous")
        }
        save_contact(contact)
        return jsonify({"success":True,"ticket_id":ticket_id}), 200
    except Exception as e:
        return jsonify({"error":str(e)}), 500

@app.route("/api/contact", methods=["GET"])
@login_required
def get_contacts_api():
    try:
        contacts = load_contacts()
        # Calculate stats
        today = datetime.now().date()
        today_count = sum(1 for c in contacts if datetime.fromisoformat(c["timestamp"]).date() == today)
        resolved_count = sum(1 for c in contacts if c.get("status") == "Resolved")
        
        return jsonify({
            "contacts": contacts[:10],  # Recent 10
            "stats": {
                "total": len(contacts),
                "today": today_count,
                "resolved": resolved_count
            }
        }), 200
    except Exception as e:
        return jsonify({"error":str(e)}), 500


@app.route("/api/analyze", methods=["POST"])
@login_required
def analyze():
    try:
        data      = request.get_json()
        if not data or "image" not in data:
            return jsonify({"error":"No image"}), 400
        b64       = data["image"]
        mime      = data.get("mime_type","image/jpeg")
        lang_code = data.get("language","en")
        lang_name = LANGS.get(lang_code,"English")
        weather   = data.get("weather",{})
        if mime not in ["image/jpeg","image/png","image/webp"]: mime="image/jpeg"

        wx=""
        if weather.get("temp"):
            wx=f" Weather:{weather.get('temp')}°C,humidity {weather.get('humidity')}%,rain {weather.get('rain')}mm. Boost fungal confidence if humidity>80%."

        prompt=f"""You are LeafAI plant pathologist. Analyze image. JSON only, no markdown. All text in {lang_name}.{wx}
{{"disease_name":"...","plant_type":"... or null","risk_level":"Low/Medium/High","confidence":40-99,"icon":"emoji","description":"2-3 sentences","symptoms":["s1","s2","s3","s4"],"treatments":["t1","t2","t3","t4"],"chat_summary":"1-2 sentences","weather_note":"1 sentence or null"}}"""

        payload={"model":VISION,"messages":[{"role":"user","content":[
            {"type":"image_url","image_url":{"url":f"data:{mime};base64,{b64}"}},
            {"type":"text","text":prompt}
        ]}],"max_tokens":1200}

        r=requests.post(URL,headers=HDR,json=payload,timeout=40)
        if r.status_code!=200:
            raise Exception(r.json().get("error",{}).get("message",f"API {r.status_code}"))

        raw=r.json()["choices"][0]["message"]["content"].strip().replace("```json","").replace("```","").strip()
        res=json.loads(raw)
        for f in ["disease_name","risk_level","confidence","description"]:
            if f not in res: raise ValueError(f"Missing:{f}")
        res.setdefault("symptoms",[]); res.setdefault("treatments",[])
        res.setdefault("icon","🌿"); res.setdefault("plant_type",None)
        res.setdefault("chat_summary",res["description"]); res.setdefault("weather_note",None)
        res["language"]=lang_code

        # Update scan count
        try:
            db=get_db()
            db.execute("UPDATE users SET scan_count=scan_count+1 WHERE user_id=?",(session['user_id'],))
            db.commit()
        except Exception: pass

        return jsonify(res),200
    except json.JSONDecodeError:
        return jsonify({"error":"Invalid AI response. Try again."}),500
    except Exception as e:
        print(f"[ERROR] analyze:{e}")
        return jsonify({"error":str(e)}),500


@app.route("/api/quickscan", methods=["POST"])
@login_required
def quickscan():
    try:
        data=request.get_json()
        if not data or "image" not in data:
            return jsonify({"health_score":75,"label":"Scanning…"}),200
        b64=data["image"]; mime=data.get("mime_type","image/jpeg")
        prompt='Quick plant health. JSON only: {"health_score":0-100,"label":"2-3 words","disease":"name or null"}'
        payload={"model":VISION,"messages":[{"role":"user","content":[
            {"type":"image_url","image_url":{"url":f"data:{mime};base64,{b64}"}},
            {"type":"text","text":prompt}
        ]}],"max_tokens":80}
        r=requests.post(URL,headers=HDR,json=payload,timeout=15)
        if r.status_code!=200: return jsonify({"health_score":75,"label":"Scanning…"}),200
        raw=r.json()["choices"][0]["message"]["content"].strip().replace("```json","").replace("```","").strip()
        return jsonify(json.loads(raw)),200
    except Exception:
        return jsonify({"health_score":75,"label":"Scanning…"}),200


@app.route("/api/chat", methods=["POST"])
@login_required
def chat_api():
    try:
        data=request.get_json()
        if not data or "message" not in data:
            return jsonify({"error":"No message"}),400
        msg=data["message"].strip()
        lang_n=LANGS.get(data.get("language","en"),"English")
        hist=data.get("history",[])
        if len(msg)>1000: return jsonify({"error":"Too long"}),400

        messages=[{"role":"system","content":f"You are LeafAI plant pathologist. Respond in {lang_n} only. Help with plant diseases. Be clear, 150-250 words."}]
        for m in hist[-10:]:
            if m.get("role") in ["user","assistant"]:
                messages.append({"role":m["role"],"content":m.get("content","")})
        messages.append({"role":"user","content":msg})

        r=requests.post(URL,headers=HDR,json={"model":CHAT,"messages":messages,"max_tokens":600},timeout=30)
        if r.status_code!=200:
            raise Exception(r.json().get("error",{}).get("message",f"API {r.status_code}"))

        # Update chat count
        try:
            db=get_db(); db.execute("UPDATE users SET chat_count=chat_count+1 WHERE user_id=?",(session['user_id'],)); db.commit()
        except Exception: pass

        return jsonify({"reply":r.json()["choices"][0]["message"]["content"].strip()}),200
    except Exception as e:
        return jsonify({"error":str(e)}),500


@app.route("/api/health", methods=["GET"])
def health():
    ok=OPENROUTER_API_KEY!="paste-your-openrouter-key-here" and len(OPENROUTER_API_KEY)>10
    return jsonify({"status":"ok","api_key_set":ok,"model":VISION,"logged_in":'user_id' in session}),200


@app.route("/api/me", methods=["GET"])
@login_required
def api_me():
    user=get_current_user()
    if not user: return jsonify({"error":"Not found"}),404
    safe={k:v for k,v in user.items() if k!="password_hash"}
    return jsonify(safe),200


if __name__ == "__main__":
    if OPENROUTER_API_KEY=="paste-your-openrouter-key-here":
        print("\n⚠️  Add OpenRouter key in app.py!")
    else:
        print("\n✅ API key loaded!")
    print(f"📁 Data: {DATA_DIR}")
    print(f"🗄️  DB:   {DB_PATH}")
    print("\n🌿 LeafAI Pro v4 + Auth starting…")
    print("🌐 http://localhost:5000\n")
    app.run(host="127.0.0.1", port=5000, debug=True)
