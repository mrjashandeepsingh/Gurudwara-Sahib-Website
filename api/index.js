const apiHandler = require("./[...path].js");

module.exports = (req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const routedPath = requestUrl.searchParams.get("__nk_route");
  if (routedPath) {
    const query = new URLSearchParams(requestUrl.searchParams);
    query.delete("__nk_route");
    const queryString = query.toString();
    req.url = `/api/${routedPath}${queryString ? `?${queryString}` : ""}`;
  }
  return apiHandler(req, res);
};
