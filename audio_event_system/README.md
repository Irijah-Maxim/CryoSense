# CryoSense — Node.js Audio Event Detection & Infant Cry Classification# CryoSense — Audio Event Detection, Infant Voice/Cry Classification & Logger



This project provides a JavaScript (Node.js) scaffold for detecting audio events (energy-based), classifying infant cries with a CNN (TensorFlow.js / tfjs-node), and logging detected events.Lightweight audio event detection and classification pipeline designed for newborn infant cry detection.



Important notesOverview

- Use Node.js >=16. Install dependencies with npm: `npm install` (this will install `@tensorflow/tfjs-node`).- Real-time or batch detection (energy-based) that saves audio clips of detected events.

- TensorFlow.js Node package (`@tensorflow/tfjs-node`) provides native bindings and supports training/inference on CPU/GPU.- Classification using a CNN trained on log-mel spectrograms (training script included).

- Event logger writes JSON/CSV logs and can optionally send events to MongoDB.

Quick start

1. Install dependencies:Quick start

1. Create a virtual environment and install dependencies:

```powershell

cd "p:\IPT 2 Project\IPT2_Project\CryoSense\audio_event_system"```powershell

npm installcd "p:\IPT 2 Project\IPT2_Project\CryoSense\audio_event_system"

```python -m venv .venv

. .venv\Scripts\Activate.ps1

2. Create a manifest (CSV) of dataset files for training:python -m pip install --upgrade pip

python -m pip install -r requirements.txt

```powershell```

node dataset_prep.js --input-dir "C:\path\to\baby-crying-dataset" --out manifest.csv

```2. Prepare a CSV manifest for training (see `dataset_prep.py`). For the Kaggle dataset, run:



3. Train the CNN (example):```powershell

# example: all WAV files under data/ with label in folder name

```powershellpython dataset_prep.py --input-dir path\to\baby-crying-dataset --out manifest.csv

node train_cnn.js --list manifest.csv --out model_dir```

```

3. Train the CNN:

4. Process a directory of audio files and classify detected events:

```powershell

```powershellpython train_cnn.py --list manifest.csv --out model_cries.h5 --encoder label_encoder.pkl --epochs 50

node run.js --mode directory --dir ./data --out events```

```

4. Run the detector (live microphone):

Files

- `run.js` — CLI entrypoint (directory mode or live capture if you add mic support)```powershell

- `detector.js` — directory & file processing (energy-based detection per file)python run.py --mode live --threshold 0.01 --min-duration 0.2

- `classifier.js` — loads TFJS model if present (`model_dir`), or falls back to heuristic```

- `train_cnn.js` — training script using `@tensorflow/tfjs-node` and simple spectrogram pipeline

- `logger.js` — logs events to JSON/CSV and optionally to MongoDB (if configured)5. Or process a directory of audio files (batch):

- `dataset_prep.js` — build manifest CSV from dataset directory

```powershell

Caveatspython run.py --mode directory --dir ./data/test --out-dir events

- This scaffold uses a simplified spectrogram pipeline for TFJS training: it computes STFT and rescales to a fixed shape. For best results, consider preprocessing in Python (librosa) and exporting numpy arrays, or extend the JS pipeline to compute mel filterbanks.```

- Live microphone capture is not included by default; you can add `mic` or `node-portaudio` for that feature.

Notes

Dataset- The training script expects short or trimmed audio clips; it pads/trims to a fixed duration (default 2s).

- Example dataset: https://www.kaggle.com/datasets/mennaahmed23/baby-crying-dataset- `classifier.py` will try to load `model_cries.h5` and `label_encoder.pkl` if present; otherwise it falls back to a simple heuristic.

- `sounddevice` requires PortAudio; on Windows, pip wheels are normally available.

If you want, I can:

- Run `npm install` in your workspace terminal and perform a quick smoke import (it may take time to install TFJS native bindings),Dataset

- Extend training preprocessing to compute mel filterbanks in JS, or- Example dataset (Kaggle): https://www.kaggle.com/datasets/mennaahmed23/baby-crying-dataset

- Add live microphone capture support.

Security & Privacy

- This repo stores audio clips locally in `events/` by default. Ensure you follow applicable privacy rules when collecting/processing infant audio.
