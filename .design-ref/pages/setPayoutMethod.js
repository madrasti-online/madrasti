function setPayoutMethod(m){if(state.role!=='tutor'||!['bank','paypal','western'].includes(m))return;state.payoutMethod=m;state.page=tutorData.bank?'bankedit':'bank';render()}
