#!/usr/bin/env bash
# Prepara a VM (Ubuntu 24.04): Docker, swap e ~/carteira/.env com segredos aleatórios. Pode rodar de novo.
# No PC: ssh <endereço> 'bash -s' -- <endereço> < docker/deploy/setup-vm.sh
set -euo pipefail
site=${1:?informe o endereço público do site}

sudo apt-get update -qq </dev/null
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2 </dev/null
sudo usermod -aG docker "$USER"

# Sem limite, os logs dos contêineres encheriam o disco.
echo '{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}' | sudo tee /etc/docker/daemon.json >/dev/null
sudo systemctl restart docker

# A VM tem 1 GB de RAM; o swap absorve os picos (claude/deploy-azure.md).
if [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  sudo swapon -a
fi
# zswap comprime a memória antes de mandá-la ao disco, que é lento: sem ele, uma rajada de acessos dava erro 500.
echo 'w /sys/module/zswap/parameters/enabled - - - - 1' | sudo tee /etc/tmpfiles.d/zswap.conf >/dev/null
sudo systemd-tmpfiles --create /etc/tmpfiles.d/zswap.conf

mkdir -p ~/carteira/data/raw
cd ~/carteira
if [ ! -f .env ]; then
  umask 077
  db_password=$(openssl rand -hex 24)
  cat > .env <<ENV
COMPOSE_FILE=docker-compose.yml:docker-compose.deploy.yml
COMPOSE_PROFILES=app
SITE_ADDRESS=$site
POSTGRES_USER=carteira
POSTGRES_PASSWORD=$db_password
DATABASE_URL=postgresql://carteira:$db_password@postgres:5432/carteira_dev
SHADOW_DATABASE_URL=postgresql://carteira:$db_password@postgres:5432/carteira_shadow
NODE_ENV=production
CORS_ORIGIN=https://$site
JWT_ACCESS_SECRET=$(openssl rand -hex 48)
AUTH_RATE_LIMIT_MAX=20
ENV
fi
sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=$site|; s|^CORS_ORIGIN=.*|CORS_ORIGIN=https://$site|" .env
echo "VM pronta."
