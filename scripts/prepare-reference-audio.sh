#!/usr/bin/env bash
set -euo pipefail

work=.captures/v5-audio
mkdir -p "$work"
for cue in 0258 2371 0966 0608 1286; do
  if [[ ! -s "$work/$cue.wav" ]]; then
    curl -fSs --max-time 60 "https://bigsoundbank.com/UPLOAD/bwf-en/$cue.wav" -o "$work/$cue.part"
    mv "$work/$cue.part" "$work/$cue.wav"
  fi
done

loop_take() {
  local cue=$1 offset=$2 duration=$3 seam=$4 endtime=$5 boost=$6 output=$7
  ffmpeg -nostdin -v error -y -ss "$offset" -t "$duration" -i "$work/$cue.wav" \
    -filter_complex "[0:a]highpass=f=25,volume=${boost}dB,asplit=3[body][tail][head];[body]atrim=start=${seam}:end=${endtime},asetpts=PTS-STARTPTS[middle];[tail]atrim=start=${endtime},asetpts=PTS-STARTPTS[ending];[head]atrim=end=${seam},asetpts=PTS-STARTPTS[opening];[ending][opening]acrossfade=d=${seam}[wrap];[middle][wrap]concat=n=2:v=0:a=1,alimiter=limit=0.68:level=0[out]" \
    -map '[out]' -c:a libopus -b:a 96k "$work/$output.ogg"
}

ffmpeg -nostdin -v error -y -i "$work/0258.wav" -af 'highpass=f=70,afade=t=in:d=0.03,alimiter=limit=0.63:level=0' \
  -c:a libopus -b:a 96k "$work/horn.ogg"
loop_take 0966 13 4 0.16 3.84 12 engine-idle
loop_take 1286 24 4 0.18 3.82 0 engine-driving
loop_take 2371 1.4 3.2 0.16 3.04 0 tyre
loop_take 0608 24 31 0.8 30.2 0 street
cp docs/real-world-v5/recordings.json "$work/recordings.json"
node scripts/import-recordings.mjs "$work/recordings.json" --dry-run
