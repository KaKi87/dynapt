# dynapt — App-specific configuration

Configurations for apps already tested with [dynapt](README.md), to be added to the `apps` array of `/opt/dynapt/config.json`.

For the generic information, see *[App options](README.md#app-options)*.

## Open source apps

Configurations for these apps are documented on a related issue/discussion, which you probably come from :

- [bat](https://github.com/sharkdp/bat/issues/323#issuecomment-2323572873)
- [code-server](https://github.com/coder/code-server/issues/2600#issuecomment-2323550416)
- [Etcher](https://github.com/balena-io/etcher/issues/4059#issuecomment-2323893199)
- [GitHub Desktop](https://github.com/shiftkey/desktop/issues/105#issuecomment-2323564520)
- [Helium Browser](https://github.com/imputnet/helium-linux/issues/86#issuecomment-3571248678)
- [Hoppscotch](https://github.com/hoppscotch/releases/issues/13#issuecomment-7158012754)
- [IPFS Desktop](https://github.com/ipfs/ipfs-desktop/issues/691#issuecomment-2323571447)
- [Jitsi Meet](https://github.com/jitsi/jitsi-meet-electron/issues/576#issuecomment-2848151962)
- [Legcord](https://github.com/Legcord/Legcord/issues/985#issuecomment-3992255292)
- [LosslessCut](https://github.com/mifi/lossless-cut/discussions/1811#discussioncomment-10517191)
- [PDFSam](https://github.com/torakiki/pdfsam/issues/236#issuecomment-2323568526)
- [scrcpy](https://github.com/Genymobile/scrcpy/issues/1010#issuecomment-2323996634)
- [Zen Browser](https://github.com/zen-browser/desktop/discussions/1593#discussioncomment-15064021)

## Proprietary apps

### [Discord](https://discord.com)

```json
        {
            "name": "Discord",
            "url": "https://discord.com/api/download?platform=linux&format=deb"
        }
```

### [Free Download Manager](https://www.freedownloadmanager.org)

```json
        {
            "name": "Free Download Manager",
            "url": "https://files2.freedownloadmanager.org/6/latest/freedownloadmanager.deb"
        }
```

### [kDrive](https://www.infomaniak.com/en/apps/download-kdrive)

```json
        {
            "name": "kDrive",
            "url": "https://www.infomaniak.com/drive/latest",
            "jq": ".[\"linux-amd64\"].downloadurl",
            "appimage": true
        }
```

*(Replace `amd64` with `arm64` if applicable).*

### [Kiro](https://kiro.dev)

```json
        {
            "name": "Kiro",
            "url": "https://prod.download.desktop.kiro.dev/stable/metadata-linux-x64-deb-stable.json",
            "jq": ".releases[].updateTo.url | select(endswith(\".deb\"))"
        }
```

### [LM Studio](https://lmstudio.ai)

```json
        {
            "name": "LM Studio",
            "url": "https://lmstudio.ai/download/latest/linux/x64",
            "appimage": true
        }
```
