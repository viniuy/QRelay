# QRelay privacy policy

Effective 23 November 2026. This covers QRelay for Windows, Android and iPhone.

## The short version

QRelay collects nothing about you. It has no accounts, no analytics, no ads and no tracking. Files move from one screen to another camera as QR codes. They never pass through a server, ours or anyone else's.

## The camera

On Android and iPhone, QRelay turns the camera on only while the Receive or Scan screen is open. On Receive, each camera frame is decoded on your device to read the QR code in it, then thrown away. Those frames are never saved, recorded or sent anywhere.

On Scan, the camera takes a photo only when you press the shutter. The photos become a PDF stored in QRelay's own folder on your phone. They leave the phone only if you save a copy somewhere else or send the file.

When you ask QRelay to read the text on a page (in Scan, or Image to Word in Edit), the reading happens on your device. The text reader and its English and Filipino language data are part of the app; nothing is downloaded, and no page or text is sent anywhere.

QRelay for Windows sends and edits files. It never uses the camera.

## Your files

- **Sending:** QRelay reads a file only after you pick it. It encrypts the file (AES-256-GCM) and shows it on screen as a stream of QR codes. Anyone whose camera reads the first, amber code (the key) can open the file, so send only to someone in front of you.
- **Receiving:** QRelay asks before it accepts anything. Accepted files are saved in the app's own storage on the phone.
- **Edits** such as compressing an image or converting to PDF happen on your device. On Windows, edited files are saved in `Documents\QRelay\edited`.

## What stays on your device

QRelay keeps a list of your recent files (file name, size, time, and whether it was sent, received, scanned or edited) and your settings. Both stay on your device. Uninstalling QRelay from the Microsoft Store or from a phone removes them. Files in `Documents\QRelay` on Windows stay there until you delete them.

## Network use

- **Windows:** QRelay makes no network connections.
- **Android and iPhone:** when it starts, QRelay asks Expo's update service (expo.dev) whether a newer version of the app is available. That request carries the app version, the platform and a random installation ID that Expo uses to deliver updates. It contains nothing about you or your files. Expo's handling of it is covered by [Expo's privacy policy](https://expo.dev/privacy).

## Children

QRelay collects no personal information from anyone, children included.

## Changes

If this policy changes, the new version will be posted at this address with a new effective date.

## Contact

Questions about privacy: open an issue at [github.com/viniuy/QRelay/issues](https://github.com/viniuy/QRelay/issues).
