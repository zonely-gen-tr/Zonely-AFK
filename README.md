# Zonely Minecraft AFK Bot

Keep an authorized Minecraft account connected while you manage it from the panel. The service runs the bot sessions on your host and reports their state through a web API and a live connection.

[Windows ZIP](https://github.com/zonely-gen-tr/Zonely-AFK/releases/latest/download/Zonely-AFK-Windows.zip) · [Linux ZIP](https://github.com/zonely-gen-tr/Zonely-AFK/releases/latest/download/Zonely-AFK-Linux.zip) · [Checksums](SHA256SUMS.txt)

## Before you start

Use Docker Engine with Compose v2 on Linux or Docker Desktop in Linux container mode on Windows 10 or 11. On Windows Server, run the Linux installer inside a Linux VM.

Reserve TCP ports 80 and 443 for this installation. If another service already uses them, plan a separate host or a shared reverse proxy. Route `afk.example.com` to the service host. Allow WebSocket upgrades on `/ws` if you use another reverse proxy.

## Installation

1. Download the archive for your operating system and extract it outside the public web directory.
2. Set `site` in `setup.json` to your actual domain, such as `example.com`. Omit the scheme, path and www prefix. Replace the example domain in the DNS instructions above with your domain.
3. On Windows, launch `Setup-Windows.cmd`. On Linux, run `bash setup-linux.sh` from the extracted directory.
4. Open the Minecraft AFK Bot settings. Enter the `afk` address and `afk_key` from `panel.json`. Check the connection and save.

## Check your installation

Use a server where you have permission to run a bot. Start one test session, confirm its status changes in the panel, then disconnect it.

Keep the installation folder private. It contains generated keys and connection settings. Back it up before changing machines or updating the service.

## License

The [Zonely Software License](LICENSE) lets you install and privately customize this project for Zonely sites you operate. Resale, independent redistribution and reuse in unrelated products require written permission. Third-party components keep their own licenses.
