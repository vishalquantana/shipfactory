#!/usr/bin/env bash
# Public-repo safety scan for ShipFactory's plugin content (run by CI on every PR, and by contributors before a PR).
# usage: scripts/confidentiality-scan.sh [path ...]      (default: the plugin folders - skills, commands, agents, scripts, templates)
# Extra private patterns (e.g. a team's client names) can be added without publishing them:
#   SCAN_DENYLIST=/path/to/denylist.txt scripts/confidentiality-scan.sh   (one Perl regex per line, # comments)
# Exit 0 = clean, 1 = findings. Each finding prints as  file:line: [rule] text
# A known-safe line can be allowed by adding a Perl regex to scripts/scan-allow.txt (matched against "file:line: text").
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
allow="$here/scan-allow.txt"
r="$(cd "$here/.." && pwd)"
[ $# -eq 0 ] && set -- "$r/skills" "$r/commands" "$r/agents" "$r/scripts" "$r/templates" "$r/.claude-plugin"

files=$(find "$@" -type f \( -name '*.md' -o -name '*.json' -o -name '*.js' -o -name '*.mjs' -o -name '*.sh' -o -name '*.py' \
  -o -name '*.yml' -o -name '*.yaml' -o -name '*.html' -o -name '*.svg' -o -name '*.txt' -o -name '*.css' \) \
  -not -path '*/.git/*' -not -path '*/node_modules/*' -not -name confidentiality-scan.sh -not -name scan-allow.txt 2>/dev/null)
[ -z "$files" ] && { echo "scan: no files"; exit 0; }

# shellcheck disable=SC2086
perl -CA -e '
  use utf8; binmode STDOUT, ":encoding(UTF-8)"; binmode STDERR, ":encoding(UTF-8)";
  my $allowf = shift @ARGV; my $denyf = shift @ARGV; my (@allow, @deny);
  if (open my $a, "<", $allowf) { while (<$a>) { chomp; next if /^\s*(#|$)/; push @allow, qr/$_/ } }
  if ($denyf && open my $d, "<", $denyf) { while (<$d>) { chomp; next if /^\s*(#|$)/; push @deny, qr/$_/i } }
  my @rules = (
    [email      => qr/\b[A-Za-z0-9._%+-]+@(?!(?:example\.(?:com|org)|users\.noreply\.github\.com|anthropic\.com)\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/],
    [phone      => qr/(?:\+\d{1,3}[\s.-]?)?\(?\d{2,5}\)?[\s.-]\d{3,5}[\s.-]\d{3,5}\b|\+\d{10,13}\b/],
    [money      => qr/(?:₹|\bRs\.?|\bINR|\bAED|\bUSD|\bJMD|\bAUD|£|€)\s?\d[\d,]*(?:\.\d+)?|\$\s?\d[\d,]*\.\d+|\$\s?\d{2,}[\d,]*(?:\s?(?:k|m|bn|cr|lakh|million|\/(?:mo|month|yr|user)))?/i],
    [crore_lakh => qr/\b\d[\d.,]*\s?(?:cr|crore|lakh|lakhs)\b/i],
    [salary     => qr/\bsalar(?:y|ies)\b|\bpayroll\b|\bCTC\b/i],
    [bank       => qr/\bbank\s+(?:statement|account|balance|details|transfer)s?\b|\bIFSC\b|\bIBAN\b|\bSWIFT\b/i],
    [personal_path => qr/\/Users\/[A-Za-z]|\/home\/[a-z][\w-]*\/|C:\\Users\\/],
    [keychain   => qr/find-generic-password[^\n]*-s\s+(?!pexels-api-key\b)[\w.-]+/],
    [secret     => qr/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[abpr]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,})/],
    [internal_url => qr/(?<![\w.-])[\w-]+\.quantana\.(?:app|top)\b|\bquantana\.(?:app|top)\b|bitwarden\.[\w-]+\.(?:top|internal|local)\b/i],
    [private_key=> qr/-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  );
  push @rules, map { [denylist => $_] } @deny;
  my $n = 0;
  for my $f (@ARGV) {
    open my $fh, "<:encoding(UTF-8)", $f or next; my $ln = 0;
    while (my $l = <$fh>) {
      $ln++; chomp $l;
      for my $r (@rules) {
        my ($name, $re) = @$r;
        next unless $l =~ $re;
        my $hit = "$f:$ln: $l";
        next if grep { $hit =~ $_ } @allow;
        my $t = length($l) > 160 ? substr($l, 0, 160) . "…" : $l;
        print "$f:$ln: [$name] $t\n"; $n++;
      }
    }
  }
  if ($n) { print STDERR "\nconfidentiality scan: $n finding(s). Remove them, or (if truly safe) add a regex to scripts/scan-allow.txt and explain why in the PR.\n"; exit 1 }
  print "confidentiality scan: clean\n";
' "$allow" "${SCAN_DENYLIST:-}" $files
