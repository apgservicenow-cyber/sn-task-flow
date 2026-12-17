# Prints auth headers as JSON for .mcp.json "headersHelper" (fresh OAuth token each connect).
. (Join-Path $PSScriptRoot 'sn_oauth.ps1')
@{ Authorization = "Bearer $(Get-SnToken)" } | ConvertTo-Json -Compress
