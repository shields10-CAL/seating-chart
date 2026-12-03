(() => {
  const $ = id => document.getElementById(id);
  $('changePasswordForm').addEventListener('submit', async event => {
    event.preventDefault();
    const currentPassword = $('currentPassword').value, newPassword = $('newPassword').value, confirmPassword = $('confirmPassword').value;
    $('passwordError').textContent = '';
    if (newPassword !== confirmPassword || currentPassword === newPassword) { $('passwordError').textContent = 'Choose a different password and enter it twice.'; return; }
    $('changePasswordBtn').disabled = true;
    try {
      const response = await fetch('/api/required-password-change', {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentPassword,newPassword,confirmPassword})});
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Password change failed.');
      location.replace('/');
    } catch(error) { $('passwordError').textContent = error.message; $('changePasswordBtn').disabled = false; }
  });
  $('changePasswordSignOut').addEventListener('click', async () => {
    await fetch('/api/auth/sign-out',{method:'POST',credentials:'same-origin'}); location.replace('/login');
  });
})();