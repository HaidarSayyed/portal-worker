function updateBillingState() {
  const state = document.getElementById('keyState')
  state.textContent = sessionStorage.getItem('clientKey') ? 'Active' : 'Locked'
}
window.addEventListener('pageshow', updateBillingState)
window.addEventListener('billingchange', updateBillingState)
