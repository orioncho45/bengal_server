class ConflictError extends Error {
	constructor(message){
		super(message)
		this.name = 'ConflictError'
		this.statusCode = 409
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor)
	}
}
export default ConflictError
