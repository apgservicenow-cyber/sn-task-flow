# Usage:  . .\sn_oauth.ps1; $t = Get-SnToken; Invoke-SnApi "/api/now/table/sys_user?sysparm_limit=1"
# Credentials are read from .env.servicenow (gitignored via .env*).
function Get-SnEnv {
    $env = @{}
    Get-Content (Join-Path $PSScriptRoot '.env.servicenow') | Where-Object { $_ -match '^\s*[^#=]+=' } | ForEach-Object {
        $k, $v = $_ -split '=', 2
        $env[$k.Trim()] = $v
    }
    $env
}
function Get-SnToken {
    $e = Get-SnEnv
    $r = Invoke-RestMethod -Method Post -Uri "$($e.SN_BASE_URL)/oauth_token.do" `
        -ContentType 'application/x-www-form-urlencoded' `
        -Body @{ grant_type = 'password'; client_id = $e.SN_CLIENT_ID; client_secret = $e.SN_CLIENT_SECRET
                 username = $e.SN_USERNAME; password = $e.SN_PASSWORD }
    $r.access_token
}
function Invoke-SnApi([string]$Path, [string]$Method = 'Get', $Body = $null) {
    $e = Get-SnEnv
    $p = @{ Method = $Method; Uri = "$($e.SN_BASE_URL)$Path"; Headers = @{ Authorization = "Bearer $(Get-SnToken)"; Accept = 'application/json' } }
    if ($Body) { $p.Body = ($Body | ConvertTo-Json -Depth 10); $p.ContentType = 'application/json' }
    Invoke-RestMethod @p
}
