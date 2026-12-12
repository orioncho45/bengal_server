class ForbiddenError extends Error {
	constructor(message){
		super(message)
		this.name = 'ForbiddenError'
		this.statusCode = 403
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor)
	}
}
export default ForbiddenError
