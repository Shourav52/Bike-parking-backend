# Smart Campus Bike Parking — Backend

Node.js + Express + MongoDB (Mongoose) + Socket.IO

Ei backend-e ja ache:

| Requirement | Kothay |
|---|---|
| FR-01 Admin Registration | `POST /api/auth/register` (prothom account = SUPER_ADMIN) |
| FR-02 Login / Logout | `POST /api/auth/login`, `POST /api/auth/logout` (JWT, logout-e token revoke) |
| FR-03 Password Reset | `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/change-password` |
| FR-04 Role-Based Access | `requireRole('SUPER_ADMIN')`, `GET/PATCH /api/admins` |
| FR-05, FR-06 Vehicle CRUD | `GET/POST/PATCH/DELETE /api/vehicles` |
| FR-07 Duplicate Plate | `POST /api/vehicles` → 409 Conflict |
| FR-20 Vehicle Search | `GET /api/vehicles/search?q=` |
| NFR-05, NFR-06 Security | bcrypt, JWT, login rate limit, NoSQL injection sanitizer, helmet |
| FR-22 Low-Confidence Review | `GET /api/detections?status=PENDING`, `PATCH /api/detections/:id` |
| FR-23 Parking History | `GET /api/events`, `GET /api/sessions` (plate / date / type filter) |
| FR-24 Admin Dashboard | `GET /api/dashboard/summary` + Socket.IO |
| FR-25 Parking Reports | `POST /api/reports`, `GET /api/reports`, `GET /api/reports/:id/download` (PDFKit) |
| FR-13 Plate Matching | `src/services/parkingService.js` → `processDetection` |
| FR-15 Automatic Entry | `parkingService.js` → `recordEntry` |
| FR-16 Automatic Exit | `parkingService.js` → `recordExit` |
| FR-17 Time + Duration | `parking_events.event_time`, `parking_sessions.duration_min` |
| FR-18 Vehicle Status | `GET /api/vehicles/:id/status`, `GET /api/status?plate=` |
| FR-19 Occupancy | `GET /api/occupancy`, `src/services/occupancyService.js` |
| FR-21 Unauthorized Alert | `alerts` collection + `alert:new` socket event |
| NFR-07 Reliability | `src/utils/transaction.js` (MongoDB transaction) |
| NFR-09 Data Integrity | `ParkingSession` model-e partial unique index |
| NFR-10 Occupancy Consistency | `src/jobs/occupancyJob.js` + `occupancy_snapshots` |

Collection aar field name gulo document-er ER diagram (Section 7.6) theke hubohu newa.
API path gulo sequence diagram (Section 7.4) theke newa.

---

## 1. Ja install thakte hobe

- **Node.js 18 ba er upore** → https://nodejs.org (LTS version). Check: `node -v`
- **MongoDB** — duita upay, je kono ekta:
  - **A. MongoDB Atlas (recommended, free)** — cloud database, transaction support kore.
  - **B. Local MongoDB** — MongoDB Community Server install kore nijer PC-te.

---

## 2. MongoDB connect kora

### Option A: MongoDB Atlas (recommended)

1. https://www.mongodb.com/cloud/atlas e giye free account kholo.
2. **Create Cluster** → **M0 (Free)** select koro → region e Singapore/Mumbai nao → Create.
3. **Database Access** → **Add New Database User** → username aar password dao (password-e `@ # %` ei dhoroner symbol na rakhai valo). Role: *Read and write to any database*.
4. **Network Access** → **Add IP Address** → **Allow Access from Anywhere** (`0.0.0.0/0`) — development er jonno.
5. **Database** → tomar cluster-e **Connect** → **Drivers** → connection string copy koro. Dekhte emon:
   ```
   mongodb+srv://shorov:<password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority
   ```
6. `<password>` er jaygay tomar password bosao, aar `.net/` er pore database name `bike_parking` bosao:
   ```
   mongodb+srv://shorov:MyPass123@cluster0.abcde.mongodb.net/bike_parking?retryWrites=true&w=majority
   ```

### Option B: Local MongoDB

1. https://www.mongodb.com/try/download/community theke install koro (Windows-e "Install as a Service" tick deya thakle auto chalu thakbe).
2. Connection string:
   ```
   mongodb://127.0.0.1:27017/bike_parking
   ```
> Local MongoDB-te by default transaction support nei. Code nije bujhe transaction chara chalabe aar ekta warning dekhabe. Demo-te Atlas use korle transaction-o dekhate parba.

---

## 3. Project setup

```bash
cd parking-backend
npm install
```

`.env.example` file-ta copy kore `.env` naam dao:

```bash
# Windows (PowerShell)
copy .env.example .env
# Mac / Linux
cp .env.example .env
```

`.env` khule ei gulo boshao:

```env
MONGODB_URI=mongodb+srv://shorov:MyPass123@cluster0.abcde.mongodb.net/bike_parking?retryWrites=true&w=majority
JWT_SECRET=kono_lomba_random_text_dao
VISION_SERVICE_KEY=vision_er_jonno_ekta_secret
AUTH_DISABLED=false
```

`npm run seed` prothombar chalale ekta default admin toiri hoy:
**username `admin`, password `Admin1234`**. Login kore Profile theke password bodle nio.

> `.env` kokhono GitHub-e push korba na (`.gitignore`-e deya ache).

---

## 4. Run kora

```bash
npm run seed:reset   # sample gate + vehicle add kore, parking data clear kore
npm run dev          # server chalu (nodemon, code change korle auto restart)
```

Thik thakle terminal-e dekhabe:

```
[db] MongoDB connected: ...
[db] Indexes ready
[server] Running on http://localhost:5000
[job] Occupancy snapshot: 0 inside, 0 open sessions, consistent
```

Browser-e check: http://localhost:5000/api/health

---

## 5. Test kora (camera chara)

Server chalu rekhe **notun terminal** kholo:

```bash
npm run simulate
```

Eta vision service sheje 7 dhoroner reading pathay aar result dekhay:

```
PASS  1. Registered bike enters (Main Gate)        expected ENTRY_RECORDED  got ENTRY_RECORDED
PASS  2. Same bike seen again at entry             expected ALREADY_INSIDE  got ALREADY_INSIDE
PASS  3. Second registered bike enters (Back Gate) expected ENTRY_RECORDED  got ENTRY_RECORDED
PASS  4. Unregistered plate at entry               expected UNAUTHORISED    got UNAUTHORISED
PASS  5. Low-confidence reading                    expected NEEDS_REVIEW    got NEEDS_REVIEW
PASS  6. First bike leaves (Main Gate)             expected EXIT_RECORDED   got EXIT_RECORDED  (duration 95 min)
PASS  7. Bike leaves without an entry record       expected UNMATCHED_EXIT  got UNMATCHED_EXIT
Occupancy now: 1 inside (expected 1)
8/8 checks passed
```

Abar chalanor age `npm run seed:reset` dao.

**Live socket event dekhte:** arekta terminal-e `npm run watch` chalu rekhe `npm run simulate` dao — dashboard je event pabe ta print hobe.

**Data dekhte:** Atlas-e **Browse Collections**, ba **MongoDB Compass** app diye `bike_parking` database khulo.

---

## 5.0 Demo data (dashboard aar report-er jonno)

```bash
npm run demo-data
```

Gotto 7 diner nomuna entry/exit, session, alert aar 2ta review-er reading toiri kore, aar 25ta sample vehicle add kore.
**Shotorkota:** ager parking data (events, sessions, alerts, reports) muche fele. Admin, gate aar vehicle thake.

## 5.1 Unit test

```bash
npm test
```

Session duration calculation (`src/utils/duration.js`) aar plate normalisation (`src/utils/plate.js`)-er 12ta test.
Database ba server lagbe na.

```
# tests 12
# pass 12
# fail 0
```

## 5.2 Alerts page (frontend)

`parking-frontend` folder-e ache. Setup aar run korar step oi folder-er README-te.

---

## 6. API list

Admin route gulo `Authorization: Bearer <token>` chay (`AUTH_DISABLED=true` thakle lagbe na).

| Method | Path | Ke call kore | Kaj |
|---|---|---|---|
| GET | `/api/auth/setup-status` | Frontend | Kono admin ache kina |
| POST | `/api/auth/register` | Frontend | Admin toiri (prothom-ta open, pore shudhu SUPER_ADMIN) |
| POST | `/api/auth/login` | Frontend | `{ username, password }` → token |
| POST | `/api/auth/logout` | Frontend | Token batil |
| GET | `/api/auth/me` | Frontend | Logged-in admin |
| POST | `/api/auth/forgot-password` | Frontend | Reset link (dev mode-e response-e ashe) |
| POST | `/api/auth/reset-password` | Frontend | `{ token, password }` |
| POST | `/api/auth/change-password` | Frontend | `{ current_password, new_password }` |
| GET / PATCH | `/api/admins`, `/api/admins/:id` | SUPER_ADMIN | Admin list, active/role change |
| GET | `/api/vehicles?q=&status=registered\|removed\|all&page=` | Dashboard | Vehicle list |
| GET | `/api/vehicles/search?q=` | Dashboard | Plate / student ID diye khuja + status |
| GET | `/api/vehicles/:id` | Dashboard | Ekta vehicle |
| POST | `/api/vehicles` | Dashboard | Notun vehicle (duplicate hole 409) |
| PATCH | `/api/vehicles/:id` | Dashboard | Edit |
| DELETE | `/api/vehicles/:id` | Dashboard | Remove (history thake, bhitore thakle 409) |
| POST | `/api/events` | Vision service (`x-service-key` header) | Plate reading pathano |
| GET | `/api/events?vehicle_id=&date=YYYY-MM-DD&event_type=&gate_id=&page=&limit=` | Dashboard | Entry/exit history |
| GET | `/api/sessions?vehicle_id=&is_open=true&date=` | Dashboard | Parking session list |
| GET | `/api/occupancy` | Dashboard | Ekhon koyta bike bhitore (overall + per gate) |
| GET | `/api/occupancy/snapshots?from=&to=` | Dashboard / Report | Occupancy history |
| GET | `/api/vehicles/:id/status` | Dashboard | Vehicle bhitore na baire, last seen gate |
| GET | `/api/status?plate=...` ba `?student_id=...` | Dashboard | Plate / student ID diye status |
| GET | `/api/alerts?status=open` | Dashboard | Open alert list |
| PATCH | `/api/alerts/:id` body `{ "is_resolved": true }` | Dashboard | Alert resolve |
| GET | `/api/gates` | Dashboard / Vision | Gate list aar id |
| GET | `/api/dashboard/summary` | Dashboard | Occupancy, aj-er entry/exit, alert, review count, hourly, recent activity |
| GET | `/api/detections?status=PENDING` | Review queue | Low-confidence reading list |
| PATCH | `/api/detections/:id` | Review queue | `{ "action": "correct", "plate_number": "..." }` ba `{ "action": "discard" }` |
| POST | `/api/reports` | Reports | `{ "type": "daily" \| "weekly", "date": "YYYY-MM-DD" }` → PDF |
| GET | `/api/reports` | Reports | Report list |
| GET | `/api/reports/:id/download` | Reports | PDF download (login lage) |

### `POST /api/events` request (vision service er jonno contract)

```json
{
  "plate_number": "DHAKA METRO-HA 12-3456",
  "raw_text": "DHAKA METRO-HA 12-3456",
  "confidence": 0.93,
  "gate_id": "6750f1...",
  "image_url": "/uploads/plates/abc.jpg",
  "detected_at": "2026-12-07T09:15:00.000Z"
}
```

Header: `x-service-key: <VISION_SERVICE_KEY>`

Response-er `outcome`: `ENTRY_RECORDED`, `EXIT_RECORDED`, `ALREADY_INSIDE`, `UNMATCHED_EXIT`, `UNAUTHORISED`, `NEEDS_REVIEW`

---

## 7. Onno member-der jonno (integration)

- **Member 1 (Auth & Vehicle):** `src/models/Vehicle.js` file-ta tomar. Field name bodlaba na. Plate save korar age `src/utils/plate.js` er `normalizePlate` use koro. JWT sign korbe `JWT_SECRET` diye, payload `{ id, role }`. Tomar login ready hole `.env`-e `AUTH_DISABLED=false`.
- **Member 2 & 3 (Vision / OCR):** Uporer contract onujayi `POST /api/events` call korbe. `confidence` 0 theke 1 er moddhe. Network drop hole buffer kora frame pathanor somoy asol `detected_at` diba.
- **Member 5 (Dashboard):** Socket.IO client diye connect korbe. Event: `parking:entry`, `parking:exit`, `parking:duplicate_entry`, `occupancy:update`, `alert:new`, `alert:resolved`, `detection:review`. Review queue-r jonno `parkingService.reprocessDetection(id, correctedPlate)` aar `parkingService.discardDetection(id)` ready ache — shudhu `PATCH /api/detections/:id` route banaye egulo call korbe.
- Notun route `src/app.js`-e comment kora jaygay jog korbe.

---

## 8. Common problem

| Problem | Solution |
|---|---|
| `Missing MONGODB_URI in .env file` | `.env` file banao nai ba project folder-er bahire run korcho |
| `bad auth : authentication failed` | Atlas username/password vul, ba password-e special character ache |
| `querySrv ENOTFOUND` / timeout | Atlas Network Access-e IP add koro nai, ba internet nei |
| `ECONNREFUSED 127.0.0.1:27017` | Local MongoDB chalu nei |
| Simulate-e `Is the server running?` | Ager terminal-e `npm run dev` chalu rakho |
| Simulate-e FAIL | Ager data roye geche — `npm run seed:reset` diye abar chalao |
