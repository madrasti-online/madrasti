function selfToggle(k){if(!['repeat','group','hide'].includes(k))return;qp[k]=!qp[k];if(k==='repeat'&&qp.repeat)qp.group=false;if(k==='group'&&qp.group)qp.repeat=false;render()}
