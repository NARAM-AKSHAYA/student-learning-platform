
import { apiRequest } from "./api";

export const getUserProfile = async () => {
  return await apiRequest("/users/profile", {
    method: "GET"
  });
};

export const logoutUser = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
};
