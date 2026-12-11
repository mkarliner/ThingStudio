# Installation details

How ThingStudio is packaged, where it puts its files, how to upgrade and remove it, and how to build it from source.
[Getting started](https://docs.thingstudio.net/getting-started/#step-1-install-thingstudio) has the install steps.

## Packages

Each [release](https://github.com/mkarliner/ThingStudio/releases/latest) has a package for each platform:

| Platform | Package |
| --- | --- |
| macOS, Apple Silicon (M1 and later) | `thingstudio-VERSION-macos-arm64.tar.gz` |
| macOS, Intel | `thingstudio-VERSION-macos-x86_64.tar.gz` |
| Linux, x86_64 | `thingstudio-VERSION-linux-x86_64.tar.gz` |
| Linux, ARM 64-bit (Raspberry Pi 4 and 5 on a 64-bit OS) | `thingstudio-VERSION-linux-aarch64.tar.gz` |
| Windows, x86_64 | `thingstudio-VERSION-windows-x86_64.zip` |

`SHA256SUMS` lists each package's checksum. The macOS packages are signed and notarized by Apple. For a version
other than the latest, open that release from the [releases page](https://github.com/mkarliner/ThingStudio/releases).

A package doesn't add a `thingstudio` command; start it from its folder, or by its full path. To upgrade, replace
the folder with a newer one. To remove it, delete the folder. On Linux, add your account to the `dialout` group
(`uucp` on Arch) yourself to use USB boards.

## Installer script

On macOS and Linux, the installer puts ThingStudio in `~/.local/share/thingstudio` and the `thingstudio` command in
`~/.local/bin`. Your settings live in `~/.thingstudio` (see [The ThingStudio folder](https://docs.thingstudio.net/thingstudio-folder/)).

On Windows, it puts ThingStudio in `%LOCALAPPDATA%\Thingstudio` and adds the `thingstudio` command to your PATH.
Your settings live in `%USERPROFILE%\.thingstudio`.

To upgrade, run the installer script again.

### Remove

To remove ThingStudio on macOS and Linux:

```sh
curl -fsSL https://github.com/mkarliner/ThingStudio/releases/latest/download/install.sh | sh -s -- --uninstall
```

On Windows:

```powershell
& ([scriptblock]::Create((irm https://github.com/mkarliner/ThingStudio/releases/latest/download/install.ps1))) -Uninstall
```

Upgrading and removing never touch `~/.thingstudio` (`%USERPROFILE%\.thingstudio` on Windows), or your flows, which
are saved wherever you chose. To start again as a new user, move that folder aside as well: it holds your credentials,
presets, custom nodes and board definitions.

## Tutorial flows

Every install has a `tutorials` folder. [Tutorial flows](https://docs.thingstudio.net/tutorial-flows/#where-the-folder-is) says where it is for each route.

## From source

For working on ThingStudio itself, or for trying a feature before it's released. You need git, Python 3.11 or later,
Node.js 22 (22.23 is known to work, 24.13 isn't), and `make`. `make` checks your Python and Node.js before it builds.
On a Mac, `make` comes with the Xcode command line tools (`xcode-select --install`).

Get the repository:

```
git clone https://github.com/mkarliner/ThingStudio.git
cd ThingStudio
```

In the repository folder, run `make`. This builds the editor and the user guide, installs ThingStudio into a `.venv`
folder, and puts the `thingstudio-backend` command on your PATH. Run `make` again after updating the repository. It
only rebuilds what changed. If your `python3` is older than 3.11, name a newer one: `make PYTHON=python3.12`.

Start it with `thingstudio-backend`, or `make run`. On a Mac, start it from Apple's **Terminal** app. macOS blocks
WiFi connections from a copy run from source in other terminals, such as iTerm.

### A feature that isn't released yet

New work is built on a branch before it reaches a release. To try it, check out that branch before running `make`,
replacing `branch-name` with the branch you were pointed to:

```
git fetch origin
git checkout branch-name
make
```

A branch build is unsupported: it can change or break without notice, and its user guide (`/docs` in the editor it
builds) describes that branch, not the latest release. To go back, check out `main` and run `make` again, or install a
release as in [Getting started](https://docs.thingstudio.net/getting-started/).
