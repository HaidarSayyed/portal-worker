document.addEventListener('keydown', event => {
  if (event.altKey && event.code === 'KeyL') {
    event.preventDefault()
    document.getElementById('lock').click()
  }
})
