# Inside the HTTPS viewer vhost. Only this exact route reaches the local Unix socket.
RequestReadTimeout header=10-20,MinRate=500 body=5-12,MinRate=1024
SetEnvIf Request_URI "^/api/adsb($|[/?])" atlas_no_access_log
ProxyPassMatch "^(/api/adsb)$" "unix:/run/atlas-adsb/feed.sock|http://localhost$1" timeout=4 retry=1 disablereuse=On
<LocationMatch "^/api/adsb$">
    LimitRequestBody 12288
    RequestHeader unset Cookie
    RequestHeader unset Authorization
    RequestHeader unset Forwarded
    RequestHeader unset X-Forwarded-For
    RequestHeader set X-Atlas-Peer "expr=%{CONN_REMOTE_ADDR}"
    ProxyAddHeaders Off
    Require method GET POST
</LocationMatch>
