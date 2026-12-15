[![git.kaki87.net](https://shields.kaki87.net/badge/git.kaki87.net-main-green?style=flat&logo=forgejo)](https://git.kaki87.net/KaKi87/dynapt) [![Stars](https://shields.kaki87.net/gitea/stars/KaKi87/dynapt?gitea_url=https%3A%2F%2Fgit.kaki87.net&logo=forgejo)](https://git.kaki87.net/KaKi87/dynapt)

[![github.com](https://shields.kaki87.net/badge/github.com-mirror-blue?style=flat&logo=github)](https://github.com/KaKi87/dynapt) [![Stars](https://shields.kaki87.net/github/stars/KaKi87/dynapt)](https://github.com/KaKi87/dynapt)

[![gist.github.com](https://shields.kaki87.net/badge/gist.github.com-tutorial-blue?style=flat&logo=github)](https://gist.github.com/KaKi87/f620788e9901abbfef4978eb7ad358b4) [![Stars](https://img.shields.io/github/gist/stars/f620788e9901abbfef4978eb7ad358b4)](https://gist.github.com/KaKi87/f620788e9901abbfef4978eb7ad358b4)

# dynapt

**Dyn**amic **APT** repository.

If you're frustrated that an app you're using doesn't offer automated updates, by way of an APT repository, a PPA, or a Flatpak, dynapt creates the APT repository for it, on your local machine.

It fetches DEB files and wraps AppImage files into DEBs, from GitHub releases or direct URLs, when APT asks for them. It runs as an APT transport, so it needs no web server and no open port.

![Diagram](diagram.svg)

## Requirements

- [`dpkg-dev`](https://github.com/guillemj/dpkg) (`dpkg-scanpackages`) and [`apt-utils`](https://salsa.debian.org/apt-team/apt) (`apt-ftparchive`) to generate the repository files.<sup>(1)</sup>
- [`squashfs-tools`](https://github.com/plougher/squashfs-tools) (`unsquashfs`) and `file` to unpack AppImages.<sup>(1)</sup>
- [`dwarfs`](https://github.com/mhx/dwarfs) (`dwarfsextract`) to unpack DwarFS-based AppImages, optional.<sup>(2)</sup>

<sup>(1)</sup> Installed automatically using the DEB.<br>
<sup>(2)</sup> No APT repository provides it, so install it with [`brew install dwarfs`](https://formulae.brew.sh/formula/dwarfs) or [`nix-env -iA nixpkgs.dwarfs`](https://search.nixos.org/packages?channel=26.11&query=dwarfs#show=dwarfs).

## Setup

dynapt is available as DEBs.

Download & install automatically :

```bash
wget https://git.kaki87.net/KaKi87/dynapt/releases/download/latest/dynapt-$(dpkg --print-architecture).deb && \
sudo apt install ./dynapt-$(dpkg --print-architecture).deb
```

Or manually for [`amd64`](https://git.kaki87.net/KaKi87/dynapt/releases/download/latest/dynapt-amd64.deb) (aka. `x86_64`) or [`arm64`](https://git.kaki87.net/KaKi87/dynapt/releases/download/latest/dynapt-arm64.deb) (aka. `aarch64`).

dynapt is then installed at `/opt/dynapt`. Create a `config.json` file there : `sudo nano /opt/dynapt/config.json`

And paste the following :

```json
{
    "concurrency": null,
    "apps": [
        {
            "name": "dynapt",
            "url": "https://git.kaki87.net/KaKi87/dynapt/releases/download/latest/dynapt-amd64.deb"
        }
    ]
}
```

Change `amd64` to `arm64` if applicable.

dynapt adds an `id` (a UUID) to every app on its first run and writes it back to `config.json`. Packages, downloads and the update cache are keyed on that id.

Then, make APT run dynapt for `dynapt://` URIs :

```bash
sudo ln -s /usr/bin/dynapt /usr/lib/apt/methods/dynapt
```

Add dynapt as an APT repository :

```bash
echo "deb [trusted=yes] dynapt://localhost/ ./" | sudo tee /etc/apt/sources.list.d/dynapt.list
```

And update APT, which downloads & packages your apps :

```bash
sudo apt update
```

### App-specific instructions

See [App-specific instructions](/README_APP_SPECIFIC.md) for pre-made configurations for apps already tested with dynapt. 

### App options

`apps` is a JSON array that takes the following item properties :

- `name` *(string)* : the name of the app ;
- `url` *(string)* : direct download to a DEB or AppImage ;<br>or<br>
  `github` *(object)* : GitHub release download info ;
    - `repo` *(string)* : repository in `owner/name` format ;
    - `filter` *(string)* : optional file name filter when multiple DEB/AppImage files available *(e.g. for variant or architecture)* ;
    - `prerelease` *(boolean)* : whether to download pre-releases ;
- `appimage` *(boolean or object)* : set to `true` when using AppImage instead of DEB ;
    - `bin` *(string)* : optional command name to make available in `/usr/bin` ;
- `jq` *(string)* : optional `jq` filter to apply when `url` returns JSON linking to the actual package file ;
- `id` *(string)* : auto-generated UUID, not to be provided by users, used to manage caching.

`concurrency` limits how many apps are downloaded & packaged at a time, and `null` means no limit. Set it to `1` if your device has low power or low bandwidth.

You can also add `"githubAccessToken": "<token here>"` to prevent reaching API rate limits when updating a lot of GitHub-hosted apps.

### Environment variables (optional)

| Variable | Description |
| --- | --- |
| `GITHUB_ACCESS_TOKEN` | Token for GitHub API requests. Overrides `githubAccessToken` in `config.json`. |
| `APP_WHITELIST` | Comma-separated app names. Only these apps are handled. |
| `APP_BLACKLIST` | Comma-separated app names to skip. |
| `VERBOSE` | Set to any value to also print logs to the terminal while running as an APT transport. |

## How it works

On `apt update`, dynapt checks each app for a new release, downloads what changed, and answers `Release` and `Packages`. It keeps the generated data for 60 seconds, so multiple consecutive `apt update` don't reload everything.

dynapt writes protocol messages to stdout. All its logs are copied to `dynapt.log`, and printed to stderr only if `VERBOSE` is set.

## Commands

```sh
dynapt         # run as an APT transport (what APT starts)
dynapt serve   # same as above
dynapt update  # download & package apps without APT
dynapt list    # check the status of packages handled by dynapt
dynapt clean   # remove all downloaded & packaged files
dynapt version # print the version
```

## Troubleshooting

### Logs

Get your latest log entry from `/opt/dynapt/dynapt.log` in addition to your APT command output to get help.

### Clean cache

Run `dynapt clean` to remove all previously downloaded & packaged files, then run `sudo apt update` to re-download them again.

### Manually update

To debug download issues without updating APT, run `dynapt update`.

To update APT only for the dynapt repository, run `sudo apt update -o Dir::Etc::sourcelist="sources.list.d/dynapt.list" -o Dir::Etc::sourceparts="-" -o APT::Get::List-Cleanup="0"`.

### List packages

Run `dynapt list` to check the status of packages handled by dynapt.

## Differences with deb-get & AM

[deb-get](https://github.com/wimpysworld/deb-get) is a package manager that fetches DEB files and [AM](https://github.com/ivan-hc/AM) is a package manager that fetches AppImage files.

Their fetching works similarly to dynapt's, but the difference is dynapt **isn't** a package manager : it interfaces with APT instead, letting you keep using your usual tools, whether that's `apt`, `aptitude`, Synaptic, your desktop environment's app store, etc.

## Install from source

Prerequisites :

- [Bun](https://github.com/oven-sh/bun) v1.2.0+ ;
- all packages listed at *[Requirements](#requirements)*.

```bash
git clone https://git.kaki87.net/KaKi87/dynapt.git
cd dynapt
bun install
bun run build
bun run install-dev
```

Post-install : cf. *[Setup](#setup)*.
