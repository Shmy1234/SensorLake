$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$ui = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]::Descendants

function Find-Control([string]$name) {
    $condition = [System.Windows.Automation.PropertyCondition]::new($ui::NameProperty, $name)
    $window.FindFirst($scope, $condition)
}

function Wait-Control([string]$name) {
    for ($attempt = 0; $attempt -lt 100; $attempt++) {
        $control = Find-Control $name
        if ($control) { return $control }
        Start-Sleep -Milliseconds 200
    }
    $elements = $window.FindAll($scope, [System.Windows.Automation.Condition]::TrueCondition)
    $elements | ForEach-Object { Write-Host $_.Current.Name }
    throw "Missing control: $name"
}

function Invoke-Query {
    $button = Wait-Control "Run local query"
    $button.SetFocus()
    Start-Sleep -Milliseconds 700
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

function Test-Panel {
    $process = Start-Process -FilePath "$install\sensorlake-desktop.exe" -WorkingDirectory $work -PassThru
    try {
        for ($attempt = 0; $attempt -lt 150 -and $process.MainWindowHandle -eq [IntPtr]::Zero; $attempt++) {
            Start-Sleep -Milliseconds 200
            $process.Refresh()
        }
        $window = $ui::FromHandle($process.MainWindowHandle)
        Invoke-Query
        Wait-Control "Local run complete." | Out-Null
        Rename-Item -LiteralPath $engine -NewName "saved.exe"
        Invoke-Query
        Wait-Control "Missing engine at $engine. Restore the CLI beside the app or set SENSORLAKE_BIN to its full path." | Out-Null
        Wait-Control "No local run yet." | Out-Null
        Rename-Item -LiteralPath "$install\saved.exe" -NewName "sensorlake.exe"
        Invoke-Query
        Wait-Control "Local run complete." | Out-Null
        Write-Output "Panel success, missing engine, cleared results and retry passed"
    } finally {
        $process.CloseMainWindow() | Out-Null
        if (!$process.WaitForExit(10000)) { throw "Desktop did not close" }
    }
}

function Test-Rebuild([string]$dir) {
    $source = "$dir\recording.mcap"
    $hash = (Get-FileHash -LiteralPath $source).Hash
    $copy = "$work\test recording.mcap"
    Copy-Item -LiteralPath $source -Destination $copy
    & $engine generate --seed 8 --duration-s 10 --out "$work\other.mcap" --truth "$work\other.json"
    if ($LASTEXITCODE) { throw "Generate failed" }
    & $engine index "$work\other.mcap"
    if ($LASTEXITCODE) { throw "Index failed" }
    Copy-Item -LiteralPath "$work\other.mcap.slidx" -Destination "$copy.slidx"
    $outputs = @("--out", "$work\retry.arrow", "--report", "$work\retry.json", "--include-chunks")
    & $engine query $copy --spec "$dir\spec.json" @outputs
    if ($LASTEXITCODE -ne 3) { throw "Expected stale index" }
    & $engine index $copy
    if ($LASTEXITCODE) { throw "Rebuild failed" }
    Set-Content -LiteralPath "$work\bad.json" -Value "{}" -Encoding ascii
    & $engine query $copy --spec "$work\bad.json" @outputs
    if ($LASTEXITCODE -ne 2) { throw "Expected invalid spec" }
    if (Test-Path "$work\retry.*") { throw "Unexpected outputs" }
    & $engine query $copy --spec "$dir\spec.json" @outputs
    if ($LASTEXITCODE) { throw "Retry failed" }
    if ((Get-FileHash -LiteralPath $copy).Hash -ne $hash) { throw "Recording changed" }
    Write-Output "Stale index, explicit rebuild, invalid spec, retry and recording hash passed"
}

$python = (Get-Command python.exe).Source
$root = Split-Path $PSScriptRoot
$work = Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) "Temp\SensorLake smoke $([guid]::NewGuid())"
$install = Join-Path $work "Clean install"
$engine = Join-Path $install "sensorlake.exe"
Write-Output $work
Expand-Archive -LiteralPath "$root\artifacts\SensorLake-portable.zip" -DestinationPath $install
$original = @($env:Path, $env:TEMP, $env:TMP, $env:SENSORLAKE_BIN)
try {
    $env:Path = "$env:SystemRoot\System32;$env:SystemRoot"
    $env:TEMP = $env:TMP = $work
    $env:SENSORLAKE_BIN = $null
    Test-Panel
    $runs = @(Get-ChildItem -LiteralPath $work -Directory -Filter "sensorlake-desktop-*")
    if ($runs.Count -ne 2) { throw "Expected two independent runs" }
    Test-Rebuild $runs[0].FullName
} finally {
    $env:Path, $env:TEMP, $env:TMP, $env:SENSORLAKE_BIN = $original
}
& $python "$PSScriptRoot\check_output.py" $work
if ($LASTEXITCODE) { throw "Arrow check failed" }
