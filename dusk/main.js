if (/[?&](range|encounter|gray)/.test(location.search)) import("./lab.js");
else import("./app.js");
