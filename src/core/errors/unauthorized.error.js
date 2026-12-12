class UnauthorizedError extends Error {
	constructor(message){
		super(message)
		this.name = 'UnauthorizedError'
		this.statusCode = 401
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor)
	}
}
export default UnauthorizedError
