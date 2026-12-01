# Gera o pacote do N1 Toolbox (com o motor SyncHub) para enviar a equipe: N1Toolbox-AAAAMMDD.zip, ao lado da pasta do projeto.
# Fica de fora: .venv (ambiente especifico deste PC; cada PC cria o seu), caches do Python e esta pasta de ferramentas.
$ErrorActionPreference = "Stop"
$raiz = Split-Path $PSScriptRoot -Parent
$data = Get-Date -Format "yyyyMMdd"
$destino = Join-Path (Split-Path $raiz -Parent) "N1Toolbox-$data.zip"
$temporario = Join-Path $env:TEMP "N1Toolbox-pacote"

if (Test-Path $temporario) { Remove-Item $temporario -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $temporario "N1Toolbox") | Out-Null

robocopy $raiz (Join-Path $temporario "N1Toolbox") /E /XD .venv __pycache__ ferramentas .git fonte node_modules /XF *.pyc /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Falha ao copiar os arquivos (robocopy $LASTEXITCODE)." }

if (Test-Path $destino) { Remove-Item $destino -Force }
Compress-Archive -Path (Join-Path $temporario "N1Toolbox") -DestinationPath $destino
Remove-Item $temporario -Recurse -Force

$tamanho = [math]::Round((Get-Item $destino).Length / 1KB)
Write-Host ""
Write-Host "Pacote gerado: $destino ($tamanho KB)"
Write-Host "Envie este arquivo para a equipe. O passo a passo de instalacao esta dentro do zip (arquivo LEIA-ME)."
exit 0  # o robocopy devolve 1 quando copia arquivos (sucesso); sem isto, o script terminaria com codigo 1
