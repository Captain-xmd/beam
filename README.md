# Beam

Send photos and videos between your phone and laptop over your own Wi-Fi.
No account, no cloud, no app to install, and no size limit. Files never leave your network.

## Start it (on the laptop)

1. Install Node.js (the LTS version) from https://nodejs.org. Skip if you already have it.
2. Double-click **start.bat** (Windows) or **start.command** (Mac). Or in a terminal: `node server.js`
3. The window prints two addresses:
   - `http://localhost:3000` for the laptop
   - `http://192.168.x.x:3000` for the phone (it differs on every network)

Windows may ask to allow Node.js through the firewall. Choose **Private networks** and **Allow**.

## Use it

- **Phone to laptop:** open the phone address in the phone's browser, tap **Choose photos and videos**, pick them. They are saved in the `shared-files` folder next to `server.js`.
- **Laptop to phone:** open `http://localhost:3000` on the laptop and drop files on the big box. On the phone, the files appear within a few seconds. Tap one to preview it, or tap **Download**.
- Scanning the QR code on the laptop page opens the phone address for you.

## Tips

- Both devices must be on the same Wi-Fi. No Wi-Fi at all? Turn on your phone's hotspot, join it from the laptop, and restart Beam.
- Saving to the phone gallery: on iPhone, tap Download, then open the file from Files and use Share, then Save Image/Save Video. On Android, downloads appear in Files and in Gallery.
- iPhone photos are often HEIC. The laptop browser may not preview them, but they download fine.

## Settings (optional, set before starting)

| Setting | Example | What it does |
| --- | --- | --- |
| `PIN` | `set PIN=1234` | Every device must enter this code. Use it on shared or public Wi-Fi. |
| `PORT` | `set PORT=4000` | Use a different port. |
| `SHARE_DIR` | `set SHARE_DIR=D:\Transfers` | Save files somewhere else. |
| `MAX_MB` | `set MAX_MB=2000` | Reject files above this size. |

On Mac or Linux use `PIN=1234 node server.js`.

## Safety

Anyone on your Wi-Fi who knows the address can see and download the shared files, so set a PIN on any network you don't fully trust. Don't expose port 3000 to the internet.
