function selfSetStatus(s){if(!['active','none','expired','loading'].includes(s))return false;selfSub.status=s;render();return true}
