#!/usr/bin/env bash
# C-7 audio pipeline: trims, crossfades loop points, loudness-normalises and encodes the downloaded CC0 / WaveSpeed sources
# into public/audio (Opus/WebM + AAC). Sources: see public/audio/*/manifest.json. Needs ffmpeg with libopus.
# usage: process.sh <dl dir> <out public/audio dir> <work dir>
set -euo pipefail
DL="$1"; OUT="$2"; W="$3"; mkdir -p "$OUT/ambient" "$OUT/sfx" "$W"
lufs() { ffmpeg -hide_banner -nostats -i "$1" -af ebur128 -f null - 2>&1 | grep -E "^\s+I:" | tail -1 | awk '{print $2}'; }
enc() { # $1 wav  $2 out base  $3 opus kbps  $4 aac kbps
  ffmpeg -y -hide_banner -loglevel error -i "$1" -c:a libopus -b:a "${3}k" -vbr on -application audio "$2.webm"
  ffmpeg -y -hide_banner -loglevel error -i "$1" -c:a aac -b:a "${4}k" -movflags +faststart "$2.m4a"
}
# seamless loop: segment [start, start+L+X], tail X crossfaded over head X
loopify() { # $1 in.wav  $2 L  $3 X  $4 out.wav
  local L=$2 X=$3 E; E=$(awk -v l="$2" -v x="$3" "BEGIN{print l+x}")
  ffmpeg -y -hide_banner -loglevel error -i "$1" -filter_complex "\
[0:a]asplit=3[a][b][c];\
[a]atrim=0:$X,asetpts=PTS-STARTPTS,afade=t=in:d=$X:curve=qsin[hin];\
[b]atrim=$L:$E,asetpts=PTS-STARTPTS,afade=t=out:d=$X:curve=qsin[tout];\
[hin][tout]amix=inputs=2:normalize=0[x];\
[c]atrim=$X:$L,asetpts=PTS-STARTPTS[rest];\
[x][rest]concat=n=2:v=0:a=1[o]" -map "[o]" -ar 48000 "$4"
}
norm() { # $1 in.wav  $2 target LUFS  $3 out.wav  (measure, gain, limiter)
  local I; I=$(lufs "$1"); local g; g=$(awk -v t="$2" -v i="$I" 'BEGIN{print t-i}')
  ffmpeg -y -hide_banner -loglevel error -i "$1" -af "volume=${g}dB,alimiter=limit=0.89:level=disabled" -ar 48000 "$3"
}

# ---------------- ambient ----------------
# home: CC0 pad, airy; 84 s loop
ffmpeg -y -hide_banner -loglevel error -i "$DL/pad-home.mp3" -af "atrim=0:90,asetpts=PTS-STARTPTS,highpass=f=40,lowpass=f=7000" -ar 48000 "$W/home-raw.wav"
loopify "$W/home-raw.wav" 84 6 "$W/home-loop.wav"
# city: CC0 pad + WaveSpeed city hum texture (20 s loop, repeated) underneath; 90 s loop
ffmpeg -y -hide_banner -loglevel error -i "$DL/ws-city.mp3" -af "highpass=f=35" -ar 48000 "$W/ws.wav"
loopify "$W/ws.wav" 18 2 "$W/ws-loop.wav"
norm "$W/ws-loop.wav" -24 "$W/ws-n.wav"
ffmpeg -y -hide_banner -loglevel error -stream_loop 6 -i "$W/ws-n.wav" -af "atrim=0:96,asetpts=PTS-STARTPTS" -ac 2 "$W/ws-long.wav"
ffmpeg -y -hide_banner -loglevel error -i "$DL/pad-city.mp3" -af "atrim=20:116,asetpts=PTS-STARTPTS,highpass=f=40,lowpass=f=6500" -ar 48000 "$W/citypad.wav"
norm "$W/citypad.wav" -22 "$W/citypad-n.wav"
# ws-long is periodic every 18 s; 96 = 90 + 6 so the pad loop point aligns to its own crossfade, hum is steady
ffmpeg -y -hide_banner -loglevel error -i "$W/citypad-n.wav" -i "$W/ws-long.wav" -filter_complex "[0:a][1:a]amix=inputs=2:normalize=0:weights=1 0.8" "$W/city-raw.wav"
loopify "$W/city-raw.wav" 90 6 "$W/city-loop.wav"
# room: CC0 warm pad, closer and darker; 72 s loop
ffmpeg -y -hide_banner -loglevel error -i "$DL/pad-room.mp3" -af "atrim=8:86,asetpts=PTS-STARTPTS,highpass=f=50,lowpass=f=4200" -ar 48000 "$W/room-raw.wav"
loopify "$W/room-raw.wav" 72 6 "$W/room-loop.wav"
for n in home city room; do norm "$W/$n-loop.wav" -20 "$W/$n-n.wav"; enc "$W/$n-n.wav" "$OUT/ambient/$n" 40 56; done

# ---------------- sfx ----------------
# measure short sounds by repeating them to >= 3 s so the EBU gate has something to read
sfx() { # $1 src name  $2 out name  $3 target LUFS  $4 extra filter (or "anull")
  local src="$DL/$1.mp3" w="$W/sfx-$2.wav"
  ffmpeg -y -hide_banner -loglevel error -i "$src" -af "silenceremove=start_periods=1:start_threshold=-50dB,$4,areverse,silenceremove=start_periods=1:start_threshold=-55dB,afade=t=in:d=0.012,areverse,afade=t=in:d=0.002" -ac 1 -ar 48000 "$w"
  local dur; dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$w")
  local n; n=$(awk -v d="$dur" 'BEGIN{n=int(3/(d+0.05))+1; print n}')
  ffmpeg -y -hide_banner -loglevel error -stream_loop "$n" -i "$w" "$W/rep-$2.wav"
  local I; I=$(lufs "$W/rep-$2.wav"); local g; g=$(awk -v t="$3" -v i="$I" 'BEGIN{print t-i}')
  ffmpeg -y -hide_banner -loglevel error -i "$w" -af "volume=${g}dB,alimiter=limit=0.89:level=disabled:attack=1:release=20" -ar 48000 "$W/sfxn-$2.wav"
  ffmpeg -y -hide_banner -loglevel error -i "$W/sfxn-$2.wav" -c:a libopus -b:a 40k -application audio "$OUT/sfx/$2.webm"
  ffmpeg -y -hide_banner -loglevel error -i "$W/sfxn-$2.wav" -c:a aac -b:a 64k "$OUT/sfx/$2.m4a"
  echo "$2 src=$1 dur=$dur I_rep=$I gain=$g"
}
sfx hover hover -18 "anull"
sfx click click -17 "anull"
sfx confirm confirm -17 "anull"
sfx back back -17 "anull"
sfx whoosh whoosh -17 "anull"
sfx riser riser -17 "atrim=0:1.925"
sfx crt-on crt-on -17 "anull"
sfx crt-off crt-off -17 "anull"
sfx scan scan -17 "anull"
sfx door door -17 "anull"
sfx glitch glitch -17 "anull"
sfx chime chime -17 "anull"
sfx blip1 blip-1 -18 "anull"
sfx blip2 blip-2 -18 "anull"
sfx blip3 blip-3 -18 "anull"
# CRT hum: a 6 s seamless loop, darker
ffmpeg -y -hide_banner -loglevel error -i "$DL/crt-hum.mp3" -af "highpass=f=45,lowpass=f=2500" -ac 1 -ar 48000 "$W/hum-raw.wav"
loopify "$W/hum-raw.wav" 6 1.5 "$W/hum-loop.wav"
norm "$W/hum-loop.wav" -24 "$W/hum-n.wav"
enc "$W/hum-n.wav" "$OUT/sfx/crt-hum" 32 48
