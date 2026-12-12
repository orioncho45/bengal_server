class TooManyRequestsError extends Error {
	constructor(message){
		super(message)
		this.name = 'TooManyRequestsError'
		this.statusCode = 429
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor)
	}
}
export default TooManyRequestsError
