# Sets the library up on a Windows computer with an NVIDIA card: folders, Python, engines, models and the
# two scheduled tasks. Safe to run again. Needs git, uv, ffmpeg and an ssh entry for the server.
param([string]$Root = 'D:\NabuCast', [int]$Hour = 1, [int]$Until = 7)
$ErrorActionPreference = 'Stop'
$env:UV_CACHE_DIR = "$Root\cache\uv"; $env:UV_LINK_MODE = 'copy'
'bin', 'models\llm', 'models\e5-base\onnx', 'cache', 'work', 'out', 'logs' | ForEach-Object { New-Item -ItemType Directory -Force "$Root\$_" | Out-Null }
if (-not (Test-Path "$Root\venv")) { uv venv --python 3.12 "$Root\venv" }
uv pip install --python "$Root\venv\Scripts\python.exe" -r "$PSScriptRoot\requirements.txt"
$py = "$Root\venv\Scripts\python.exe"
& $py -c "from huggingface_hub import snapshot_download as s, hf_hub_download as h; s('deepdml/faster-whisper-large-v3-turbo-ct2', local_dir=r'$Root\models\whisper-turbo'); h('unsloth/gemma-4-E4B-it-qat-GGUF', 'gemma-4-E4B-it-qat-UD-Q4_K_XL.gguf', local_dir=r'$Root\models\llm'); [h('Xenova/multilingual-e5-base', f, revision='1ec9243030a27d1a115d5c340572074c125b58b2', local_dir=r'$Root\models\e5-base') for f in ('tokenizer.json', 'onnx/model_quantized.onnx')]"
if (-not (Get-ChildItem "$Root\bin" -Recurse -Filter llama-server.exe)) {
  $from = 'https://github.com/ggml-org/llama.cpp/releases/download/b13876'
  foreach ($file in 'llama-b13876-bin-win-cuda-12.4-x64.zip', 'cudart-llama-bin-win-cuda-12.4-x64.zip') {
    curl.exe -sSL -o "$Root\bin\$file" "$from/$file"
    New-Item -ItemType Directory -Force "$Root\bin\llama" | Out-Null
    tar -xf "$Root\bin\$file" -C "$Root\bin\llama"
  }
}
function Add-Task($name, $arguments, $trigger, $about) {
  $action = New-ScheduledTaskAction -Execute "$Root\venv\Scripts\pythonw.exe" -Argument "`"$PSScriptRoot\pipeline.py`" --home `"$Root`" $arguments" -WorkingDirectory $Root
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 8) -AllowStartIfOnBatteries
  Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Description $about -Force | Out-Null
}
# Tries again every hour of the night, for a night that begins with too little free memory.
$night = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours($Hour).AddMinutes(19))
$night.Repetition = (New-ScheduledTaskTrigger -Once -At 0 -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Hours ($Until - $Hour - 1))).Repetition
Add-Task 'NabuCast Library' "run --until $Until" $night 'Writes new podcast episodes down at night: text, summaries, search. Log: logs\pipeline.log'
$start = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"; $start.Delay = 'PT12M'
# It tries again while the computer is short of memory or other programs hold the graphics card.
$start.Repetition = (New-ScheduledTaskTrigger -Once -At 0 -RepetitionInterval (New-TimeSpan -Minutes 30) -RepetitionDuration (New-TimeSpan -Hours 10)).Repetition
Add-Task 'NabuCast Library First Run' 'run --first --hours 7' $start 'Fills the library once after a start of the computer. Does nothing when it has 200 episodes.'
Get-ScheduledTask 'NabuCast*' | Select-Object TaskName, State
