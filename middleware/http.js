export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function logger(req, res, next) {
  res.on('finish', () => console.log(req.method, req.path, res.statusCode));
  next();
}

export function isObjectId(value) {
  return typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
}

export function validId(req, res, next) {
  if (!isObjectId(req.params.id)) fail(400, 'Invalid ID.');
  next();
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.code === 11000) {
    const message = error.keyPattern?.email ? 'That email is already registered.' : 'That room number already exists.';
    return res.status(409).json({ message });
  }
  if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
  const status = error.status || 500;
  if (status >= 500) console.error(error.name, error.message);
  res.status(status).json({
    message: status >= 500 ? 'The server could not complete your request.' :
      error.type === 'entity.parse.failed' ? 'Invalid JSON body.' : error.message
  });
}
