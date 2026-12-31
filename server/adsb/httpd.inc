# Inside the HTTPS viewer vhost. Allow only the specified feed routes.
RequestReadTimeout header=10-20,MinRate=500 body=5-12,MinRate=1024
SetEnvIf Request_URI "^/api/adsb($|[/?])" atlas_no_access_log
ProxyPassMatch "^(/api/adsb)$" "unix:/run/atlas-adsb/feed.sock|http://localhost$1" timeout=4 retry=1 disablereuse=On
ProxyPassMatch "^(/api/adsb/(?:upload|watch))$" "unix:/run/atlas-adsb/live.sock|http://atlas-live.localhost$1" upgrade=websocket timeout=55 retry=1 disablereuse=On
<LocationMatch "^/api/adsb(?:/(?:upload|watch))?$">
    LimitRequestBody 12288
    RequestHeader unset Cookie
    RequestHeader unset Authorization
    RequestHeader unset Forwarded
    RequestHeader unset X-Forwarded-For
    RequestHeader set X-Atlas-Peer "expr=%{CONN_REMOTE_ADDR}"
    ProxyAddHeaders Off
    Require method GET POST
</LocationMatch>
