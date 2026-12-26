
const runMiddleware = (req, res, middleware) => {
    return new Promise((resolve, reject) => {
        let completed = false;

        const next = (error) => {
            if (completed) return;
            completed = true;

            if (error) {
                reject(error);
            } else {
                resolve(true);
            }
        };

        middleware(req, res, next);

        // Middleware may finish the response without calling next().
        if (res.writableEnded) {
            completed = true;
            resolve(false);
        }
    });
};

module.exports = runMiddleware;
