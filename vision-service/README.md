# Smart Campus Bike Parking — Vision Service (Python)

Chhobi, video ba webcam theke motorcycle-er number plate pore, aar backend-e `POST /api/events` pathay.
Camera ba alada device lagbe na: **mobile-e tola chhobi/video** ba **laptop webcam** diye kaj kore
(document-er scope: *"capture from a live stream or a recorded video file"*).

| Requirement | Kothay |
|---|---|
| FR-08 Camera / video input, frame capture | `run.py` (photo, folder, video file, webcam), `server.py` (website Gate camera) |
| FR-09 Motorcycle detection | `detector.py` (YOLOv8, COCO class "motorcycle", training lage na) |
| FR-10 Plate region detection | `preprocess.find_plate_regions` (OpenCV) ba optional plate model |
| FR-11 Image pre-processing | `preprocess.enhance_plate` (grayscale, upscale, CLAHE, denoise, de-blur, deskew) |
| FR-12 OCR + normalisation + confidence | `ocr.py` (EasyOCR Bangla + English), `plate_text.py` (Bangla → English plate) |
| FR-14 Duplicate detection filter | `run.py` → `Debouncer` (ek-i plate 30 second-er moddhe ekbar) |
| NFR-02 Peak-time performance | motion check, protita 5th frame, `yolov8n`, prottek gate alada process |
| NFR-04 Confidence threshold | Confidence = 35% OCR score + 65% plate format check (shohor + okkhor + NN-NNNN). Shohor ba pura number na pele review queue |
| NFR-08 Fault tolerance | `backend_client.py` → backend offline hole `buffer/`-e save, pore pathay |
| NFR-13 Scalability | Gate naam diye backend theke gate id ney; notun gate = shudhu notun record |
| NFR-03, NFR-20 Accuracy test | `evaluate.py` (plate accuracy, character accuracy, precision, recall, time) |

## 1. Setup (Mac)

Python 3.9 ba notun lagbe (`python3 --version`).

```bash
cd vision-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

`.env` khule `VISION_SERVICE_KEY` er jaygay **parking-backend/.env er VISION_SERVICE_KEY** hubohu boshao.

> Install-e 5-10 minute lagte pare (PyTorch boro). Prothom run-e YOLOv8 (~6 MB) aar EasyOCR
> Bangla/English model (~100 MB) download hobe, tarpor internet chhara-i cholbe.

**`--show` window error dile** (`The function is not implemented`):
```bash
pip uninstall -y opencv-python-headless opencv-python
pip install opencv-python
```

## 2. Chalano

Backend chalu thakte hobe (`npm run dev`). Prottek command-er age `source .venv/bin/activate`.

```bash
# mobile-er chhobi gulo ekta folder-e rekhe:
python run.py --gate "Main Gate - Entry" --source photos/ --show

# ekta chhobi
python run.py --gate "Main Gate - Exit" --source photos/bike1.jpg

# video file (mobile-e tola)
python run.py --gate "Main Gate - Entry" --source gate.mp4 --show

# laptop webcam (live demo)
python run.py --gate "Main Gate - Entry" --source 0 --show

# backend-e na pathiye shudhu dekhte chaile
python run.py --gate "Main Gate - Entry" --source photos/ --dry-run
```

Output emon:
```
bike1.jpg
  read 'DHAKA METRO HA 12 3456'  conf 0.88  raw 'ঢাকা মেট্রো-হ ১২-৩৪৫৬'  (1.4s)
  backend: entry recorded
```
Dashboard aar Alerts page-e shathe shathe dekhabe. `--show` dile chhobi-te bike (sobuj) aar plate (holud) box dekhay; protita chhobi 1.5 second dekhay (`--wait 0` dile key chapte hoy), bondho korte `q`.

**Exit test:** ek-i chhobi `--gate "Main Gate - Exit"` diye chalale exit record hobe, duration shoho.

## 2.1 Website-er "Gate camera" page (laptop camera diye)

Plate reader-ke server hisebe chalao (alada terminal, chalu rekho):
```bash
python server.py
```
`[server] plate reader ready on http://localhost:8000` dekhale browser-e **Gate camera** page kholo →
gate select → **Turn camera on** → phone-e plate-er chhobi camera-r shamne dhoro → **Scan now**
(ba **Start auto scan**, protita 2.5 second-e nije-i pore). Entry/exit/alert shathe shathe hoy.

## 3. Valo chhobi tolar niyom

- Plate pura frame-er boro ongsho jure thakbe, shamne theke, 1-3 meter dur theke
- Din-er alo, plate-e chaya ba reflection na thake
- iPhone hole JPG pathao (Settings → Camera → Formats → Most Compatible), karon HEIC OpenCV khulte pare na
- Je bike gulo test korbe, tader plate age Vehicles page-e register kore rakho, noile "NOT REGISTERED" alert ashbe (eta-o demo-r jonno valo)

## 4. Accuracy test (report-er jonno)

```bash
python evaluate.py --images samples
```
Prothombar `samples/labels.csv` banay. Prottek chhobir pashe asol plate English-e likho (`DHAKA METRO HA 12 3456`), tarpor abar chalao:

```
Plate accuracy (exact)   : 70.0%  (14/20)
Character accuracy       : 91.3%
Precision (accepted)     : 92.9%
Recall                   : 65.0%
Average time per image   : 1.6 s
```
(Number gulo udaharon. Tomar chhobi diye je ashe seta-i report-e likhba.)

## 5. Unit test

```bash
python -m unittest discover -s tests -t .
```
16ta test: Bangla plate → English, plate region khuja, image enhance, motion, pipeline logic, debounce.
YOLO/EasyOCR lagbe na.

## Shima (sot kotha)

- Pretrained model use kora hoyeche, campus-er chhobi diye train kora hoyni. Porishkar, shamne theke tola chhobite valo kaj kore; raat, jhapsa ba bãka chhobite bhul korte pare.
- Bhul ba osompurno reading confidence kom pay aar admin-er review queue-te jay, tai bhul entry hoy na.
- Accuracy barate: Roboflow theke Bangladeshi plate dataset niye plate model train kore `PLATE_MODEL` e path dile plate khuja aro valo hobe.
