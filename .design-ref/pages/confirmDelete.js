function confirmDelete(){if(document.getElementById('delConfirm').value.trim()!=='DELETE')return showToast('Type DELETE to confirm');closeDrawer();showToast('Account deletion requested (preview)')}
