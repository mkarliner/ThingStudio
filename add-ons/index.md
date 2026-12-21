# Add-ons

Installing, updating and removing add-ons in ThingStudio App. An add-on is a ready-made set of nodes, boards,
libraries, presets or example flows that doesn't ship with ThingStudio. They come from
[ThingStudioExtras](https://github.com/mkarliner/ThingStudioExtras).

Add-ons need ThingStudio App. In ThingStudio Web the menu item is there but disabled.

## Install an add-on

1. Choose **Tools → Add-ons…**. ThingStudio fetches the list, so your computer has to be online.
2. Click **Install** beside the add-on. **Read more** opens its own page, with its wiring and what it needs.
3. If it carries Python, the window says so. Click **Install** again to go ahead.

The add-on is ready at once. Its nodes are in the palette, its boards in the **Board** menu and its example flows under
**File → Examples**.

An add-on's Python runs on your board. If one of its nodes has a compile step, that runs in the editor's sandbox, which
can't reach your files or the network.

## Update, or go back

Open **Tools → Add-ons…** to see what is new: ThingStudio doesn't check by itself, and nothing updates without you. An
add-on with a newer version has an **Update** button. Deploy a flow that uses the add-on again to send the new version to
the board.

When more than one version is listed, pick one from the menu beside the button. Picking an older one changes the
button to **Go back to** that version.

## Remove an add-on

Click **Remove**. If the open flow uses the add-on's nodes, or is for its board, the window says which and asks first.
Other flows that use it won't compile until you install it again. A board that is already running such a flow keeps
running it.

## What the window tells you

| It says | What it means |
|---|---|
| `couldn't fetch the index` | The list can't be reached. If ThingStudio has a saved copy, it shows that. Installed add-ons keep working offline. Click **Try again** when you are online. |
| `needs node-descriptor 2.2; this App has 2.1`, or another name and numbers | That version needs a newer ThingStudio. [Upgrade ThingStudio](https://docs.thingstudio.net/installation-details/) to use it. |
| `No longer listed` | It has been taken off the list. Your copy stays installed and works as before, without updates. |
| `the index's signature doesn't match`, or `the index is older` | ThingStudio refused the list, because it isn't one it can trust. Nothing changed. Try again later, and [report it](https://github.com/mkarliner/ThingStudio/issues) if it goes on. |
| `the download doesn't match the index` | The file that arrived isn't the one that was listed. Nothing was installed. Try again. |
| `Installed, but its nodes aren't loaded` | Something else has the same node, often a copy you put in `custom-nodes/` by hand. See below. |

## If you copied the files in by hand

A set from ThingStudioExtras that you copied into `~/.thingstudio/custom-nodes/` is yours, so it is used instead of the
add-on. To change over, install the add-on, then delete your copy. Flows that use the nodes don't need changing.

## Change something in an add-on

Don't edit the files in `~/.thingstudio/packages/`: an update replaces them. Copy a board, preset or node bundle
into your own [ThingStudio folder](https://docs.thingstudio.net/thingstudio-folder/) and edit the copy, which is then used instead.

To make an add-on of your own, see [Publishing add-ons](https://docs.thingstudio.net/publishing-add-ons/).
