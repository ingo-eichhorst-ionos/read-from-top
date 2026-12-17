#!/usr/bin/env bash
# Installer for the read-from-top mod for Claude Code.
#
# Checks what the mod needs, shows the result, and asks before each change.
# Every file it changes is backed up first. Run it again at any time: when all
# checks pass, it changes nothing.
#
#   ./install.sh            check and fix, asking before each change
#   ./install.sh --check    only check, change nothing
#
# Environment (mainly for testing): CLAUDE_BIN (default: claude),
# CLAUDE_SETTINGS (default: ~/.claude/settings.json),
# ZED_SETTINGS (default: ~/.config/zed/settings.json).

set -u

MOD_NAME="read-from-top"
TESTED_VERSION="2.1.347"
MOD_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLAUDE_BIN="${CLAUDE_BIN:-claude}"
SETTINGS="${CLAUDE_SETTINGS:-$HOME/.claude/settings.json}"
ZED_SETTINGS="${ZED_SETTINGS:-$HOME/.config/zed/settings.json}"
CHECK_ONLY=0
[ "${1:-}" = "--check" ] && CHECK_ONLY=1

case "$(uname -s 2>/dev/null)" in
  Darwin) OS=macos ;;
  Linux)  if grep -qi microsoft /proc/version 2>/dev/null; then OS=wsl; else OS=linux; fi ;;
  MINGW*|MSYS*|CYGWIN*) OS=windows ;;
  *) OS=unknown ;;
esac
# The meta key's name: Option on a Mac, Alt elsewhere.
if [ "$OS" = macos ]; then META=Option; else META=Alt; fi

if [ -t 1 ]; then
  BOLD=$'\e[1m'; DIM=$'\e[2m'; GREEN=$'\e[32m'; RED=$'\e[31m'; YELLOW=$'\e[33m'; RESET=$'\e[0m'
else
  BOLD=''; DIM=''; GREEN=''; RED=''; YELLOW=''; RESET=''
fi

ok()   { printf '  %s✔%s %s\n' "$GREEN" "$RESET" "$*"; }
bad()  { printf '  %s✘%s %s\n' "$RED" "$RESET" "$*"; }
warn() { printf '  %s!%s %s\n' "$YELLOW" "$RESET" "$*"; }
info() { printf '    %s%s%s\n' "$DIM" "$*" "$RESET"; }
section() { printf '\n%s%s%s\n' "$BOLD" "$*" "$RESET"; }

# Asks a yes/no question on the terminal; the default is no.
ask() {
  [ "$CHECK_ONLY" = 1 ] && return 1
  local answer
  printf '    %s [y/N] ' "$1"
  if ! read -r answer </dev/tty; then echo; return 1; fi
  case "$answer" in [yYjJ]*) return 0 ;; *) return 1 ;; esac
}

backup() {
  [ -f "$1" ] || return 0
  local copy
  copy="$1.bak-$MOD_NAME-$(date +%Y%m%d-%H%M%S)"
  cp -p "$1" "$copy" && info "Backup: $copy"
}

# ---------------------------------------------------------------- JSON tools

# Runs a jq-style edit on a strict JSON file, with jq, python3 or node.
# json_get <file> <key>...     prints the value at a key path, empty when missing
# json_set <file> <key> <val>  sets a top-level string value
# A python3 that runs: on a Mac without the Command Line Tools, /usr/bin/python3
# is a stub that fails and opens the dialog that installs them.
python_works() {
  local path
  path="$(command -v python3 2>/dev/null)" || return 1
  if [ "$path" = /usr/bin/python3 ] && [ "$(uname -s)" = Darwin ] &&
     ! xcode-select -p >/dev/null 2>&1; then
    return 1
  fi
  python3 -I -c 'import json' >/dev/null 2>&1
}

JSON_TOOL=""
if command -v jq >/dev/null 2>&1; then JSON_TOOL=jq
elif python_works; then JSON_TOOL=python3
elif command -v node >/dev/null 2>&1; then JSON_TOOL=node
fi

# replace_file <new> <file>  puts <new> in place of <file>. A symlink (dotfiles
# kept by stow or chezmoi) is written through, so it stays a link.
replace_file() {
  if [ -L "$2" ]; then
    if cat "$1" >"$2"; then rm -f "$1"; else rm -f "$1"; return 1; fi
  else
    mv "$1" "$2"
  fi
}

json_get() {
  local file="$1"; shift
  [ -f "$file" ] || return 0
  case "$JSON_TOOL" in
    jq) jq -r --args 'getpath($ARGS.positional) | if . == null then empty else tostring end' "$@" <"$file" 2>/dev/null ;;
    python3) python3 -I -c 'import json,sys
v=json.load(open(sys.argv[1]))
for k in sys.argv[2:]: v=v.get(k) if isinstance(v,dict) else None
print("" if v is None else json.dumps(v) if isinstance(v,bool) else v)' "$file" "$@" 2>/dev/null ;;
    node) node -e 'let v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
for (const k of process.argv.slice(2)) v=(v&&typeof v==="object")?v[k]:undefined;
console.log(v==null?"":String(v))' "$file" "$@" 2>/dev/null ;;
  esac
}

# plugin_field <id> <field>  prints <field> of plugin <id> in the plugin list on stdin.
plugin_field() {
  case "$JSON_TOOL" in
    jq) jq -r --arg id "$1" --arg f "$2" '[.[] | select(.id == $id)][0][$f] | if . == null then empty else tostring end' 2>/dev/null ;;
    python3) python3 -I -c 'import json,sys
m=[p for p in json.load(sys.stdin) if p.get("id")==sys.argv[1]]; v=m[0].get(sys.argv[2]) if m else None
print("" if v is None else json.dumps(v) if isinstance(v,bool) else v)' "$1" "$2" 2>/dev/null ;;
    node) node -e 'const m=JSON.parse(require("fs").readFileSync(0,"utf8")).filter(p=>p.id===process.argv[1]);
const v=m.length?m[0][process.argv[2]]:undefined; console.log(v==null?"":String(v))' "$1" "$2" 2>/dev/null ;;
  esac
}

json_set() {
  local file="$1" key="$2" value="$3" tmp
  mkdir -p "$(dirname "$file")"
  [ -f "$file" ] || printf '{}\n' >"$file"
  tmp="$(mktemp "${file}.XXXXXX")" || return 1
  case "$JSON_TOOL" in
    jq) jq --arg k "$key" --arg v "$value" '.[$k] = $v' "$file" >"$tmp" ;;
    python3) python3 -I -c 'import json,sys
d=json.load(open(sys.argv[1])); d[sys.argv[2]]=sys.argv[3]
print(json.dumps(d, indent=2, ensure_ascii=False))' "$file" "$key" "$value" >"$tmp" ;;
    node) node -e 'const fs=require("fs"); const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
d[process.argv[2]]=process.argv[3]; console.log(JSON.stringify(d,null,2))' "$file" "$key" "$value" >"$tmp" ;;
    *) rm -f "$tmp"; return 1 ;;
  esac
  if [ $? -eq 0 ] && [ -s "$tmp" ]; then
    replace_file "$tmp" "$file"
  else
    rm -f "$tmp"; return 1
  fi
}

json_valid() {
  case "$JSON_TOOL" in
    jq) jq empty "$1" >/dev/null 2>&1 ;;
    python3) python3 -I -c 'import json,sys; json.load(open(sys.argv[1]))' "$1" >/dev/null 2>&1 ;;
    node) node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$1" >/dev/null 2>&1 ;;
    *) return 1 ;;
  esac
}

# json_set_path <file> <value> <key>...  sets a string value at a nested path.
json_set_path() {
  local file="$1" value="$2" tmp; shift 2
  mkdir -p "$(dirname "$file")"
  [ -f "$file" ] || printf '{}\n' >"$file"
  tmp="$(mktemp "${file}.XXXXXX")" || return 1
  case "$JSON_TOOL" in
    jq) jq --arg v "$value" --args 'setpath($ARGS.positional; $v)' "$@" <"$file" >"$tmp" ;;
    python3) python3 -I -c 'import json,sys
f,v,*path=sys.argv[1:]; d=json.load(open(f)); o=d
for k in path[:-1]: o=o.setdefault(k,{})
o[path[-1]]=v; print(json.dumps(d, indent=2, ensure_ascii=False))' "$file" "$value" "$@" >"$tmp" ;;
    node) node -e 'const fs=require("fs"); const [f,v,...path]=process.argv.slice(1);
const d=JSON.parse(fs.readFileSync(f,"utf8")); let o=d;
for (const k of path.slice(0,-1)) o=(o[k]??={}); o[path[path.length-1]]=v;
console.log(JSON.stringify(d,null,2))' "$file" "$value" "$@" >"$tmp" ;;
    *) rm -f "$tmp"; return 1 ;;
  esac
  if [ $? -eq 0 ] && [ -s "$tmp" ]; then replace_file "$tmp" "$file"; else rm -f "$tmp"; return 1; fi
}

# Compares two dotted versions: 0 when $1 >= $2.
version_at_least() {
  local IFS=.
  # shellcheck disable=SC2206
  local a=($1) b=($2) i
  for i in 0 1 2; do
    local x="${a[$i]:-0}" y="${b[$i]:-0}"
    [ "$x" -gt "$y" ] 2>/dev/null && return 0
    [ "$x" -lt "$y" ] 2>/dev/null && return 1
  done
  return 0
}

FAILED=0
CHANGED=0
RETEST=0

printf '%sread-from-top installer%s\n' "$BOLD" "$RESET"
info "Mod folder: $MOD_DIR"
if [ "$OS" = windows ]; then
  warn "This is the installer for macOS and Linux. On Windows, run install.ps1 in PowerShell."
  exit 1
fi
[ "$CHECK_ONLY" = 1 ] && info "Check only: nothing is changed."

# ---------------------------------------------------------------- 1. Claude Code

section "1. Claude Code"
if ! command -v "$CLAUDE_BIN" >/dev/null 2>&1; then
  bad "Claude Code (claude) is not on the PATH."
  info "Install it first: https://docs.claude.com/en/docs/claude-code"
  exit 1
fi
VERSION="$("$CLAUDE_BIN" --version 2>/dev/null | grep -Eo '[0-9]+\.[0-9]+\.[0-9]+' | head -1)"
if [ -z "$VERSION" ]; then
  warn "Could not read the version of Claude Code."
elif version_at_least "$VERSION" "$TESTED_VERSION"; then
  ok "Claude Code $VERSION (tested with $TESTED_VERSION)"
else
  warn "Claude Code $VERSION is older than $TESTED_VERSION, the version the mod was tested with."
  info "It may work. If not, update with: claude update"
fi

# ---------------------------------------------------------------- 2. Fullscreen

section "2. Fullscreen mode"
SETTINGS_BAD=""
NO_FLICKER="${CLAUDE_CODE_NO_FLICKER:-}"
[ -z "$NO_FLICKER" ] && NO_FLICKER="$(json_get "$SETTINGS" env CLAUDE_CODE_NO_FLICKER)"
if [ "$NO_FLICKER" = 0 ]; then
  warn "CLAUDE_CODE_NO_FLICKER=0 is set: it keeps Claude Code in the classic view."
  info "Remove it (from your shell or the env of $SETTINGS) for the fullscreen view."
fi
if [ -n "${TMUX:-}" ]; then
  warn "You are inside tmux: there Claude Code starts in the classic view by default."
  info "In a Claude Code session, /read-from-top shows whether the fullscreen view is on."
fi
if [ -z "$JSON_TOOL" ]; then
  warn "No JSON tool found (jq, python3 or node), so the installer cannot read $SETTINGS."
  info "Make sure it contains: \"tui\": \"fullscreen\""
else
  TUI="$(json_get "$SETTINGS" tui)"
  if [ -f "$SETTINGS" ] && ! json_valid "$SETTINGS"; then
    bad "$SETTINGS is not valid JSON. The installer does not touch it."
    info "Fix it by hand, then add: \"tui\": \"fullscreen\""
    FAILED=1; SETTINGS_BAD=1
  elif [ "$TUI" = "fullscreen" ]; then
    ok "\"tui\": \"fullscreen\" is set in $SETTINGS"
  else
    bad "Claude Code does not run in fullscreen mode${TUI:+ (\"tui\": \"$TUI\")}."
    info "Without it the mod shows no button and its shortcuts do nothing."
    info "This changes how Claude Code looks in every session."
    if ask "Set \"tui\": \"fullscreen\" in $SETTINGS?"; then
      backup "$SETTINGS"
      if json_set "$SETTINGS" tui fullscreen; then
        ok "Fullscreen mode is set. It applies to sessions started from now on."
        CHANGED=1
      else
        bad "Could not write $SETTINGS."; FAILED=1
      fi
    else
      FAILED=1
    fi
  fi
fi

# ---------------------------------------------------------------- 3. Option as Meta

# Reads one key press from the terminal and prints its bytes as hex. Waits as
# long as it takes; Ctrl+C still stops the installer (exit status 130).
read_key_hex() {
  local saved bytes
  saved="$(stty -g </dev/tty)" || return 1
  trap 'stty "$saved" </dev/tty 2>/dev/null; echo >/dev/tty; exit 130' INT TERM
  trap 'stty "$saved" </dev/tty 2>/dev/null' EXIT
  stty -icanon -echo min 1 time 0 </dev/tty  # one key, no echo, signals still on
  bytes="$(dd bs=32 count=1 </dev/tty 2>/dev/null | od -An -tx1)"
  stty min 0 time 2 </dev/tty                 # the rest of the sequence, if split
  bytes="$bytes $(dd bs=32 count=1 </dev/tty 2>/dev/null | od -An -tx1)"
  stty "$saved" </dev/tty
  trap - EXIT INT TERM
  echo $bytes
}

zed_has_meta() {
  [ -f "$ZED_SETTINGS" ] && grep -Eq '"option_as_meta"[[:space:]]*:[[:space:]]*true' "$ZED_SETTINGS"
}

# Zed's settings file allows comments and trailing commas, so it is edited as
# text: flip an existing value, or add the key after the file's opening brace.
zed_set_meta() {
  mkdir -p "$(dirname "$ZED_SETTINGS")"
  if [ ! -f "$ZED_SETTINGS" ]; then
    printf '{\n  "terminal": {\n    "option_as_meta": true\n  }\n}\n' >"$ZED_SETTINGS"
    return 0
  fi
  backup "$ZED_SETTINGS"
  local tmp
  tmp="$(mktemp "${ZED_SETTINGS}.XXXXXX")" || return 1
  if grep -Eq '"option_as_meta"' "$ZED_SETTINGS"; then
    sed -E 's/("option_as_meta"[[:space:]]*:[[:space:]]*)false/\1true/' "$ZED_SETTINGS" >"$tmp"
  elif grep -Eq '^[[:space:]]*"terminal"[[:space:]]*:[[:space:]]*\{[[:space:]]*$' "$ZED_SETTINGS"; then
    awk '!done && /^[[:space:]]*"terminal"[[:space:]]*:[[:space:]]*\{[[:space:]]*$/ {print; print "    \"option_as_meta\": true,"; done=1; next} {print}' \
      "$ZED_SETTINGS" >"$tmp"
  elif grep -Eq '"terminal"[[:space:]]*:' "$ZED_SETTINGS"; then
    rm -f "$tmp"; return 1   # a "terminal" block in a shape this script does not edit
  else
    awk '!done && /^[[:space:]]*\{[[:space:]]*$/ {print; print "  \"terminal\": {"; print "    \"option_as_meta\": true"; print "  },"; done=1; next} {print}' \
      "$ZED_SETTINGS" >"$tmp"
  fi
  if zed_has_meta_in "$tmp"; then replace_file "$tmp" "$ZED_SETTINGS"; else rm -f "$tmp"; return 1; fi
}
zed_has_meta_in() { grep -Eq '"option_as_meta"[[:space:]]*:[[:space:]]*true' "$1"; }

meta_hint() {
  if [ "$OS" != macos ]; then
    info "Most terminals on Linux and Windows send Alt as Meta. When nothing or a plain ↑ arrives,"
    info "something before Claude Code takes Alt+↑: the terminal, the IDE, tmux or the desktop."
    info "Free the key there, or choose other shortcuts."
    return
  fi
  case "${TERM_PROGRAM:-}" in
    Apple_Terminal) info "Terminal: Settings › Profiles › Keyboard › \"Use Option as Meta key\"" ;;
    iTerm.app)      info "iTerm2: Settings › Profiles › Keys › \"Left Option key\" and \"Right Option key\": Esc+" ;;
    zed)            info "Zed: in $ZED_SETTINGS: \"terminal\": { \"option_as_meta\": true }" ;;
    vscode)         info "VS Code / Cursor: Option+↑/↓ need no setting (they arrive as Ctrl+↑/↓, which the mod takes);"
                    info "other Option shortcuts need the setting \"terminal.integrated.macOptionIsMeta\": true" ;;
    ghostty)        info "Ghostty: in ~/.config/ghostty/config: macos-option-as-alt = true" ;;
    WezTerm)        info "WezTerm: in .wezterm.lua: config.send_composed_key_when_left_alt_is_pressed = false" ;;
    *)              info "Look for \"Option as Meta\" or \"Option as Alt\" in your terminal's settings." ;;
  esac
  info "Then Option no longer types special characters (such as @ ~ [ ] { } | on a German layout)."
}

# A shortcut as the mod reads it: modifiers joined by +, then one key.
valid_shortcut() {
  printf '%s' "$1" | tr 'A-Z' 'a-z' |
    grep -Eq '^((ctrl|control|shift|meta|alt|option|opt)\+)+([a-z0-9]|[[:punct:]]|up|down|left|right|pageup|pgup|pagedown|pgdn|home|end|return|enter|tab|escape|esc|backspace|delete|space)$'
}

# True when one of the shortcuts given needs the Meta key.
uses_meta() {
  printf '%s\n' "$@" | tr 'A-Z' 'a-z' | grep -Eq '(^|\+)(meta|alt|option|opt)\+'
}
# Whether a shortcut is the meta key alone and ↑: the mod takes Ctrl+↑ for it,
# as VS Code's terminal (and Cursor's) sends Option/Alt+↑ as Ctrl+↑.
takes_ctrl_up() {
  printf '%s\n' "$@" | tr 'A-Z' 'a-z' | tr -d ' ' | grep -Eq '^(meta|alt|option|opt)\+up$'
}

# Asks for one shortcut on the terminal; Enter keeps $2. Sets KEY.
read_shortcut() {
  local answer
  while :; do
    printf '    %s [%s]: ' "$1" "$2"
    if ! read -r answer </dev/tty; then echo; KEY="$2"; return; fi
    answer="$(printf '%s' "$answer" | tr -d '[:space:]' | tr 'A-Z' 'a-z')"
    if [ -z "$answer" ]; then KEY="$2"; return; fi
    if valid_shortcut "$answer"; then KEY="$answer"; return; fi
    bad "\"$answer\" is not a shortcut. Modifiers (ctrl, shift, meta) joined by +, then a key."
  done
}

# Asks for both shortcuts, Enter keeping the ones in brackets. Sets BACK and
# FORWARD, and NEW_BACK and NEW_FORWARD when they differ from what is set.
choose_shortcuts() {
  local back forward
  while :; do
    read_shortcut "Jump back   " "$BACK"; back="$KEY"
    read_shortcut "Jump forward" "$FORWARD"; forward="$KEY"
    [ "$back" != "$forward" ] && break
    bad "Both are $back: choose two different shortcuts."
  done
  BACK="$back"; FORWARD="$forward"
  if [ "$BACK" = "$CUR_BACK" ] && [ "$FORWARD" = "$CUR_FORWARD" ]; then
    NEW_BACK=""; NEW_FORWARD=""
    ok "Shortcuts: $BACK / $FORWARD"
  else
    NEW_BACK="$BACK"; NEW_FORWARD="$FORWARD"
    ok "The mod will use $BACK / $FORWARD (saved in step 4)."
  fi
}

# Has the person press Meta+↑ once; sets KEY_FAILED when it does not arrive as such.
test_meta_key() {
  local hex code=0
  printf '    Test: press %s%s+↑%s once, to see whether this terminal passes it on (Enter skips) ' "$BOLD" "$META" "$RESET"
  hex="$(read_key_hex)" || code=$?
  echo
  [ "$code" = 130 ] && exit 130
  # Meta+↑: CSI 1;3A (or 1;4/1;7/1;8 with more modifiers), or ESC before ↑.
  case " $hex " in
    "  "|" 0a "|" 0d "|" 0d 0a ")
      warn "Test skipped. In a session, press $META+↑ once and run /read-from-top to see it there." ;;
    *" 1b 5b 31 3b 33 41 "*|*" 1b 5b 31 3b 34 41 "*|*" 1b 5b 31 3b 37 41 "*|*" 1b 5b 31 3b 38 41 "*|*" 1b 1b 5b 41 "*|*" 1b 1b 4f 41 "*)
      ok "$META+↑ arrives as Meta+↑." ;;
    *" 1b 5b 31 3b 35 41 "*)
      if takes_ctrl_up "$BACK" "$FORWARD"; then
        ok "$META+↑ arrives as Ctrl+↑, as VS Code and Cursor send it. The mod takes that for $META+↑."
      else
        KEY_FAILED=1; bad "$META+↑ arrives as Ctrl+↑, as VS Code and Cursor send it. The mod takes that only for meta+up."
      fi ;;
    *" 1b 5b 41 "*|*" 1b 4f 41 "*)
      KEY_FAILED=1; bad "$META+↑ arrives as a plain ↑: the terminal does not send $META as Meta." ;;
    *)
      KEY_FAILED=1; bad "$META+↑ arrives as something else (bytes: $hex)." ;;
  esac
}

section "3. Shortcuts"
info "Terminal: ${TERM_PROGRAM:-unknown}, system: $OS"
KEY_FAILED=""
NEW_BACK=""
NEW_FORWARD=""
# The mod's list entry, read here so the shortcuts it has now can be shown.
LIST="$("$CLAUDE_BIN" plugin list --json 2>/dev/null)"
INSTALLED="$(printf '%s' "$LIST" | grep -Eo "\"id\"[[:space:]]*:[[:space:]]*\"$MOD_NAME@[^\"]*\"" | head -1 | sed -E 's/.*"([^"]+)"$/\1/')"
CUR_BACK=""; CUR_FORWARD=""
if [ -n "$INSTALLED" ] && [ -z "$SETTINGS_BAD" ]; then
  CUR_BACK="$(json_get "$SETTINGS" pluginConfigs "$INSTALLED" options backKey)"
  CUR_FORWARD="$(json_get "$SETTINGS" pluginConfigs "$INSTALLED" options forwardKey)"
fi
valid_shortcut "$CUR_BACK" || CUR_BACK=meta+up         # the mod's defaults
valid_shortcut "$CUR_FORWARD" || CUR_FORWARD=meta+down
BACK="$CUR_BACK"; FORWARD="$CUR_FORWARD"
if [ "$CHECK_ONLY" = 1 ] || ! [ -r /dev/tty ] || ! [ -t 0 ]; then
  ok "Shortcuts: $BACK / $FORWARD"
  if ! uses_meta "$BACK" "$FORWARD"; then :
  elif [ "$OS" = macos ] && [ "${TERM_PROGRAM:-}" = zed ] && zed_has_meta; then
    ok "option_as_meta is on in $ZED_SETTINGS"
  else
    warn "Not tested whether $META+↑ arrives: that needs an interactive terminal (run without --check)."
    meta_hint
  fi
else
  info "meta is the $META key. Press Enter to keep a shortcut, or type another, such as ctrl+shift+up."
  choose_shortcuts
  if uses_meta "$BACK" "$FORWARD"; then test_meta_key; fi
  if [ -n "$KEY_FAILED" ]; then
    if [ "$OS" = macos ] && [ "${TERM_PROGRAM:-}" = zed ] && ! zed_has_meta; then
      info "Zed sends Option as Meta only with \"option_as_meta\": true (off by default)."
      info "Then Option no longer types special characters (such as @ ~ [ ] { } | on a German layout)."
      if ask "Set it in $ZED_SETTINGS?"; then
        if zed_set_meta; then
          ok "Set. It takes effect in a new terminal tab."
          CHANGED=1; RETEST=1; KEY_FAILED=""
        else
          bad "Could not edit $ZED_SETTINGS safely. Add it by hand:"
          info "\"terminal\": { \"option_as_meta\": true }"
        fi
      fi
    elif [ "$OS" = macos ] && [ "${TERM_PROGRAM:-}" = zed ]; then
      info "option_as_meta is already on in $ZED_SETTINGS, but this tab was opened before."
      info "Open a new terminal tab in Zed and run the installer again."
      RETEST=1; KEY_FAILED=""
    else
      meta_hint
    fi
  fi
  if [ -n "$KEY_FAILED" ]; then
    info "Other shortcuts, without $META (Enter keeps these; a key the terminal or desktop"
    info "takes for itself, such as Ctrl+↑ on a Mac, does not work either):"
    choose_shortcuts
    uses_meta "$BACK" "$FORWARD" && FAILED=1
  fi
fi

# ---------------------------------------------------------------- 4. Load the mod

section "4. Load the mod automatically"
JUST_INSTALLED=""
MOD_LOADS=""   # set once the mod is installed for the user and enabled
ENABLED=true; SCOPE=user
if [ -n "$INSTALLED" ] && [ -n "$JSON_TOOL" ]; then
  ENABLED="$(printf '%s' "$LIST" | plugin_field "$INSTALLED" enabled)"
  SCOPE="$(printf '%s' "$LIST" | plugin_field "$INSTALLED" scope)"
  case "$SCOPE" in ''|null) SCOPE=user ;; esac
  [ "$ENABLED" = false ] || ENABLED=true
fi
PLUGIN_DIRS="${CLAUDE_CODE_PLUGIN_DIRS:-}"
[ -z "$PLUGIN_DIRS" ] && PLUGIN_DIRS="$(json_get "$SETTINGS" env CLAUDE_CODE_PLUGIN_DIRS)"
IN_DIRS=""
TILDE="~"   # in a variable: a literal ~ in the replacement may be expanded or kept quoted
if printf '%s' ":$PLUGIN_DIRS:" | grep -Fq ":$MOD_DIR:" ||
   printf '%s' ":$PLUGIN_DIRS:" | grep -Fq ":${MOD_DIR/#"$HOME"/$TILDE}:"; then
  IN_DIRS=1
fi

if [ -n "$SETTINGS_BAD" ]; then
  bad "Claude Code cannot read $SETTINGS, so it cannot tell whether the mod is installed and on."
  info "Fix $SETTINGS first, then run ./install.sh again."
  INSTALLED=""; IN_DIRS=""; FAILED=1
elif [ -n "$INSTALLED" ] && [ "$SCOPE" != user ]; then
  bad "Installed as $INSTALLED for one project only (scope: $SCOPE)."
  info "For every session: claude plugin install $INSTALLED --scope user"
  FAILED=1
elif [ -n "$INSTALLED" ] && [ "$ENABLED" = false ]; then
  bad "Installed as $INSTALLED, but disabled."
  if ask "Enable it?"; then
    if "$CLAUDE_BIN" plugin enable "$INSTALLED"; then ok "Enabled."; CHANGED=1; MOD_LOADS=1; else bad "Could not enable it."; FAILED=1; fi
  else
    FAILED=1
  fi
elif [ -n "$INSTALLED" ]; then
  ok "Installed as $INSTALLED"
  MOD_LOADS=1
elif [ -n "$IN_DIRS" ]; then
  ok "Loaded from CLAUDE_CODE_PLUGIN_DIRS"
else
  bad "The mod is not installed, so it does not start with Claude Code."
  info "This adds $MOD_DIR as a plugin marketplace and installs the mod from it (scope: user)."
  info "Claude Code then reads the mod from this folder: keep the folder where it is."
  if ask "Install it now?"; then
    set -- plugin install "$MOD_NAME" --marketplace "$MOD_DIR"
    [ -n "$NEW_BACK" ] && set -- "$@" --config "backKey=$NEW_BACK" --config "forwardKey=$NEW_FORWARD"
    if "$CLAUDE_BIN" "$@"; then
      ok "Installed. It starts with every new Claude Code session."
      info "A note that its options are not set yet is fine: the defaults apply."
      INSTALLED="$MOD_NAME@$MOD_NAME"; JUST_INSTALLED=1; CHANGED=1; MOD_LOADS=1
    else
      bad "The install failed (see above)."; FAILED=1
    fi
  else
    FAILED=1
    info "For one session only: claude --plugin-dir \"$MOD_DIR\""
  fi
fi
if [ -n "$NEW_BACK" ] && [ -n "$INSTALLED" ] && [ -z "$JUST_INSTALLED" ]; then
  KEYS_ID="$INSTALLED"
  backup "$SETTINGS"
  if json_set_path "$SETTINGS" "$NEW_BACK" pluginConfigs "$KEYS_ID" options backKey &&
     json_set_path "$SETTINGS" "$NEW_FORWARD" pluginConfigs "$KEYS_ID" options forwardKey; then
    ok "Shortcuts saved in $SETTINGS."
    CHANGED=1
  else
    bad "Could not save the shortcuts. Set them in /config: backKey and forwardKey."; FAILED=1
  fi
elif [ -n "$NEW_BACK" ] && [ -n "$IN_DIRS" ]; then
  # A mod loaded from a folder has no install id to keep its options under.
  bad "The shortcuts are not saved: the mod loads from CLAUDE_CODE_PLUGIN_DIRS, not as an installed plugin."
  info "Set them in a session with /config (backKey: $NEW_BACK, forwardKey: $NEW_FORWARD)."
  FAILED=1
elif [ -n "$NEW_BACK" ] && [ -z "$INSTALLED" ]; then
  warn "The shortcuts are not saved: the mod is not installed. Set them in /config: backKey and forwardKey."
fi
if [ -n "$INSTALLED" ] && [ -n "$IN_DIRS" ]; then
  warn "The mod is also listed in CLAUDE_CODE_PLUGIN_DIRS, so it may load twice."
  info "Remove $MOD_DIR from CLAUDE_CODE_PLUGIN_DIRS (env in $SETTINGS)."
fi
[ -n "$MOD_LOADS" ] && info "Start Claude Code without --plugin-dir for this folder: the mod loads by itself."

# ---------------------------------------------------------------- Result

section "Result"
if [ "$FAILED" = 0 ] && [ "$RETEST" = 1 ]; then
  ok "Everything else is in place."
  warn "Option as Meta is set but takes effect in a new terminal tab: open one and run ./install.sh again to confirm."
  exit 0
elif [ "$FAILED" = 0 ]; then
  ok "Everything is in place."
  [ "$CHANGED" = 1 ] && info "Start a new Claude Code session, then check with /plugin that $MOD_NAME is active."
  info "In a session, /read-from-top checks the same from inside Claude Code."
  exit 0
else
  warn "Not everything is in place (see the ✘ above). Run ./install.sh again after fixing it."
  exit 2
fi
