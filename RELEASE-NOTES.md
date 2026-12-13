

## What's new

- **Search the side rail.** A search box sits at the top of the Terminals list. Ctrl+Shift+F jumps to it from anywhere, including from inside a terminal (Ctrl+F is still find-in-terminal). It matches tab names, group names and the names of panes inside split tabs. Up and Down move through the matches, Enter jumps to the exact pane, Esc clears the search, and a second Esc goes back to the terminal.
- **Bottom bar.** Minimized panes now live in a bar along the bottom of the window, above the status bar. Right-click the bar, or any item on it, to hide that item or bring hidden ones back. The bar can hide itself when you leave it alone and come back when the mouse reaches the bottom edge. Settings > Bottom bar has every option, and View > Bottom bar brings back a bar you hid. Minimized panes stay minimized after a restart.
- **Hide inactive terminals.** A button under the Terminals / Conversations switch hides every tab that has no running terminal (the greyed-out rows marked Exited) and shows them again. Nothing is closed: showing them puts every row back where it was. The tab you are on never hides, search still finds hidden terminals, and the choice is remembered across restarts.
- **Fix: terminals come back clean after switching tabs.** Returning to a tab no longer shows scattered or overlapping text or a missing bottom line. TermX redraws a terminal the moment it comes back on screen.

This update does not restart the terminal daemon. Terminals that are running stay running.

## Install

Download **TermX-Setup-0.4.0-x64.exe** below and run it. Windows may show "Windows protected your PC": click **More info**, then **Run anyway**. Existing installs update in place. TermX also installs this update itself at your next launch.

## One-time setup for updates

TermX fetches updates through the GitHub CLI. Install it from https://cli.github.com, then run `gh auth login` once in any terminal and sign in with the GitHub account that has access to this repository. Without that, TermX still works, but it cannot see new releases.
