/* PEK demo app - session helpers shared by every page. Client-side only:
   this is a test target, not an example of how to build authentication. */
(function () {
  var KEY = 'pek-demo-user';
  var ACCOUNT = { email: 'demo@example.com', password: 'demo1234' };

  window.pekDemo = {
    account: ACCOUNT,
    signIn: function (email, password) {
      var ok = email.trim().toLowerCase() === ACCOUNT.email && password === ACCOUNT.password;
      if (ok) sessionStorage.setItem(KEY, ACCOUNT.email);
      return ok;
    },
    signOut: function () { sessionStorage.removeItem(KEY); },
    currentUser: function () { return sessionStorage.getItem(KEY); },
  };
})();
