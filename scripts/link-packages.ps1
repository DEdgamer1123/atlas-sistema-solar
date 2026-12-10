# Enlaza los paquetes actuales del preview con la ruta que espera el build modular.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'preview\atlas-v3\packages'
$link = Join-Path $root 'research\phase2b-modular\packages'
if (-not (Test-Path $target)) { throw "No existe el directorio de paquetes: $target" }
$parent = Split-Path -Parent $link
if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
if (Test-Path $link) {
  $item = Get-Item $link -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { Remove-Item $link -Force }
  else { throw "La ruta $link ya existe y no es un enlace. Muévela antes de continuar." }
}
New-Item -ItemType Junction -Path $link -Target $target | Out-Null
Write-Host "Enlace creado: $link -> $target"
