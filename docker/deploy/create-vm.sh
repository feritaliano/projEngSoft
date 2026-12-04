#!/usr/bin/env bash
# Cria a VM grátis na Azure e mostra o endereço. Cole no Azure Cloud Shell (Bash), com a chave SSH pública em SSH_KEY.

create_vm() {
  [ -n "$SSH_KEY" ] || { echo "Falta SSH_KEY."; return 1; }
  az provider register -n Microsoft.Compute --wait && az provider register -n Microsoft.Network --wait || return
  # A conta de estudante só libera algumas regiões, e cada conta tem a sua lista.
  local regions size region available
  regions=$(az policy assignment list --query "[].parameters.listOfAllowedLocations.value[]" -o tsv)
  echo "Regiões liberadas:" ${regions:-"lista não encontrada; tentando as mais comuns"}
  for size in Standard_B2ats_v2 Standard_B1s; do
    for region in ${regions:-brazilsouth eastus eastus2}; do
      available=$(az vm list-skus -l "$region" --size "$size" --query "[?length(restrictions[?type=='Location'])==\`0\`].name" -o tsv) || return
      [ -n "$available" ] || continue
      echo "Criando $size em $region..."
      az group show -n carteira-b3 -o none 2>/dev/null || az group create -n carteira-b3 -l "$region" -o none || return
      # Sem cota ou sem vaga, tenta o próximo tamanho ou região.
      az vm create -g carteira-b3 -n carteira-b3 -l "$region" --size "$size" --image Ubuntu2404 \
        --os-disk-size-gb 32 --storage-sku StandardSSD_LRS --public-ip-sku Standard \
        --public-ip-address-dns-name carteira-b3-2026 --admin-username azureuser --ssh-key-values "$SSH_KEY" -o none || continue
      az vm open-port -g carteira-b3 -n carteira-b3 --port 80,443 -o none &&
        echo "PRONTO: $(az vm show -d -g carteira-b3 -n carteira-b3 --query fqdns -o tsv)"
      return
    done
  done
  echo "Não deu para criar a VM grátis em nenhuma região liberada."
}
create_vm
