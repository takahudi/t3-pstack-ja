#!/usr/bin/env bash
# Append a well-formed row to a show-me-your-work decision log (TSV).
# Usage:
#   log.sh <logfile> <phase> <decision> <why> <evidence> <result>
#   log.sh --start <logfile> <run-id> [why]
set -euo pipefail

usage() {
	printf 'usage:\n  log.sh <logfile> <phase> <decision> <why> <evidence> <result>\n  log.sh --start <logfile> <run-id> [why]\n' >&2
	exit 1
}

# Strip tabs/newlines/CR so cells stay on one line, and prefix any cell
# whose first char a spreadsheet would parse as a formula (=, +, -, @)
# with a single quote. The skill expects this log to be read in
# spreadsheets, so attacker-controlled evidence (PR titles, filenames,
# generated text) must not become formula execution when a reviewer
# opens the file.
clean() {
	local v
	v=$(printf '%s' "$1" | tr '\t\n\r' '   ')
	case "$v" in
		=*|+*|-*|@*) printf "'%s" "$v" ;;
		*) printf '%s' "$v" ;;
	esac
}

ensure_parent_and_header() {
	local logfile="$1"
	local logdir
	logdir="$(dirname "$logfile")"
	if [ -n "$logdir" ] && [ "$logdir" != "." ] && [ ! -d "$logdir" ]; then
		mkdir -p "$logdir"
	fi
	# Use `>>` here, never `>`. A network mount can fail this test for a log
	# that exists. Then the cost is one stray header line, not the rows.
	if [ ! -s "$logfile" ]; then
		printf 'ts\tphase\tdecision\twhy\tevidence\tresult\n' >> "$logfile"
	fi
}

append_row() {
	local logfile="$1"
	shift
	ensure_parent_and_header "$logfile"
	local ts
	ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
	printf '%s\t%s\t%s\t%s\t%s\t%s\n' \
		"$ts" "$(clean "$1")" "$(clean "$2")" "$(clean "$3")" "$(clean "$4")" "$(clean "$5")" \
		>> "$logfile"
}

if [ "${1:-}" = "--start" ]; then
	if [ "$#" -lt 3 ] || [ "$#" -gt 4 ]; then
		usage
	fi
	logfile="$2"
	run_id="$3"
	why="${4:-run handoff}"
	if [ ! -s "$logfile" ]; then
		append_row "$logfile" "start" "initial run" "$why" "$run_id" "started"
		exit 0
	fi
	# Pass the sanitized run-id through ENVIRON (not -v) and force string
	# comparison with a fixed prefix so IDs like "001" vs "1" or backslashes
	# are never coerced or escape-interpreted by awk.
	sanitized_id="$(clean "$run_id")"
	range="$(ME="$sanitized_id" awk -F'\t' '
		$1 == "ts" && $2 == "phase" { next }
		NF < 6 { next }
		{
			count++
			ts[count] = $1
			phase[count] = $2
			ev[count] = $5
			if ($2 == "start") {
				last_start = count
			}
		}
		END {
			if (count == 0) {
				print "EMPTY"
				exit
			}
			if (last_start > 0 && ("x" ev[last_start]) == ("x" ENVIRON["ME"])) {
				print "SAME"
				exit
			}
			first_idx = (last_start > 0) ? last_start : 1
			if (first_idx == count) {
				print ts[count]
			} else {
				print ts[first_idx] ".." ts[count]
			}
		}
	' "$logfile")"
	case "$range" in
		EMPTY) append_row "$logfile" "start" "initial run" "$why" "$run_id" "started" ;;
		SAME) exit 0 ;;
		*) append_row "$logfile" "start" "$range" "$why" "$run_id" "resumed" ;;
	esac
	exit 0
fi

if [ "$#" -ne 6 ]; then
	usage
fi

logfile="$1"
shift
append_row "$logfile" "$1" "$2" "$3" "$4" "$5"
