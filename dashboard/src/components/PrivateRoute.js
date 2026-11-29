import { loginUrl } from "../api";

// Shows the dashboard only when a login token is saved; otherwise goes to the login page.
const PrivateRoute = ({ children }) => {
  if (localStorage.getItem("token")) return children;
  window.location.replace(loginUrl);
  return null;
};

export default PrivateRoute;
