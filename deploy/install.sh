#!/usr/bin/env bash
# ⛵ Shipyard one-line installer for Ubuntu / Debian servers:
#
#   curl -fsSL https://raw.githubusercontent.com/Yashasshetty21/Shipyard/main/deploy/install.sh | bash
#
# It asks for your domains and a password, checks your DNS, then runs deploy/setup.sh.
# Non-interactive: DASHBOARD_HOST=… APPS_DOMAIN=… [SHIPYARD_PASSWORD=…] bash install.sh
set -euo pipefail

REPO_RAW="${REPO_RAW:-https://raw.githubusercontent.com/Yashasshetty21/Shipyard/main}"
bold=$'\e[1m'; dim=$'\e[2m'; yellow=$'\e[33m'; reset=$'\e[0m'
say()  { printf '%s\n' "$*"; }
warn() { printf '%s!!%s %s\n' "$yellow" "$reset" "$*"; WARNED=1; }
die()  { printf '\n%s!!%s %s\n\n' "$yellow" "$reset" "$*"; exit 1; }
WARNED=0
TTY=0; { [ -r /dev/tty ] && : </dev/tty; } 2>/dev/null && TTY=1

say ""
say "${bold}⛵ Shipyard installer${reset}  ${dim}self-hosted PaaS that fixes itself and sleeps when idle${reset}"
say ""

# --- checks --------------------------------------------------------------------------
command -v apt-get >/dev/null || die "This installer supports Ubuntu/Debian servers (apt-get not found)."
if [ "$(id -u)" -eq 0 ] && ! command -v sudo >/dev/null; then apt-get update -y >/dev/null && apt-get install -y sudo >/dev/null; fi
command -v sudo >/dev/null || die "Run this as root or as a user who can use sudo."
command -v curl >/dev/null || die "curl is required."

# --- questions -----------------------------------------------------------------------
ask() { # ask VAR "question" [default]
  local var=$1 question=$2 default=${3:-} answer
  [ -n "${!var:-}" ] && return
  [ "$TTY" = 1 ] || die "No terminal to ask questions. Set $var=… and run again."
  read -r -p "  $question${default:+ [$default]}: " answer </dev/tty
  printf -v "$var" '%s' "${answer:-$default}"
}

IP="$(curl -fsS4 --max-time 5 https://api.ipify.org 2>/dev/null || curl -fsS4 --max-time 5 https://ifconfig.me 2>/dev/null || true)"
say "  This server's public IP: ${bold}${IP:-unknown}${reset}"
say "  ${dim}At your DNS provider, point two A records at it: your dashboard name and *.<apps domain>.${reset}"
say ""

ask DASHBOARD_HOST "Dashboard domain (e.g. shipyard.example.com)"
ask APPS_DOMAIN "Apps domain, apps live at <name>.<this> (e.g. apps.example.com)"
DASHBOARD_HOST="$(echo "$DASHBOARD_HOST" | tr '[:upper:]' '[:lower:]' | xargs)"
APPS_DOMAIN="$(echo "$APPS_DOMAIN" | tr '[:upper:]' '[:lower:]' | sed 's/^\*\.//' | xargs)"
DOMAIN_RE='^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
[[ "$DASHBOARD_HOST" =~ $DOMAIN_RE ]] || die "\"$DASHBOARD_HOST\" doesn't look like a domain name."
[[ "$APPS_DOMAIN" =~ $DOMAIN_RE ]] || die "\"$APPS_DOMAIN\" doesn't look like a domain name."

if [ -z "${SHIPYARD_PASSWORD:-}" ] && [ "$TTY" = 1 ]; then
  read -r -s -p "  Dashboard password (12+ characters, or press Enter to generate one): " SHIPYARD_PASSWORD </dev/tty
  say ""
fi
if [ -n "${SHIPYARD_PASSWORD:-}" ] && [ "${#SHIPYARD_PASSWORD}" -lt 12 ]; then
  die "The password must be at least 12 characters."
fi

# --- DNS check (warn, don't block: DNS can take a while to update) ------------------
check_dns() {
  local name=$1 got
  got="$( { getent ahostsv4 "$name" 2>/dev/null || true; } | awk 'NR==1 {print $1}')"
  if [ -z "$got" ]; then warn "$name doesn't resolve yet."
  elif [ -n "$IP" ] && [ "$got" != "$IP" ]; then warn "$name points to $got, not this server ($IP)."
  else say "  ✔ $name → $got"; fi
}
say ""
check_dns "$DASHBOARD_HOST"
check_dns "check-$RANDOM.$APPS_DOMAIN"   # any name under the wildcard should resolve
if [ "$WARNED" = 1 ]; then
  say "  ${dim}HTTPS certificates can't be issued until DNS points here. You can continue and fix DNS later.${reset}"
  if [ "$TTY" = 1 ]; then
    read -r -p "  Continue anyway? [y/N]: " go </dev/tty
    [[ "$go" =~ ^[Yy] ]] || die "Stopped. Fix DNS, then run the installer again."
  fi
fi

# --- install -------------------------------------------------------------------------
say ""
say "${bold}Installing…${reset} (a few minutes)"
SETUP="$(mktemp)"
curl -fsSL "$REPO_RAW/deploy/setup.sh" -o "$SETUP"
DASHBOARD_HOST="$DASHBOARD_HOST" APPS_DOMAIN="$APPS_DOMAIN" SHIPYARD_PASSWORD="${SHIPYARD_PASSWORD:-}" bash "$SETUP"
rm -f "$SETUP"
