# MADP's nginx gateway with its config baked in, so docker-compose.yml needs no config files on the server.
# Built by ops/deploy/docker-compose.yml as registry.sampledge.com/madp/gateway:<MADP_VERSION>.
FROM nginx:1.30.8-alpine
COPY 00-default.conf /etc/nginx/conf.d/default.conf
COPY 01-log-format.conf 02-resolver.conf 11-definition-map.conf 21-headers.inc 51-project-routing.conf /etc/nginx/conf.d/
# nginx's entrypoint fills ${MADP_HOST} into this template at start.
COPY 91-server-madp.conf.template /etc/nginx/templates/91-server-madp.conf.template
