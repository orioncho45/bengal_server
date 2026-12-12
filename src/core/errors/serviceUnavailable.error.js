class ServiceUnavailableError extends Error {
	constructor(message){
		super(message)
		this.name = 'ServiceUnavailableError'
		this.statusCode = 503
		if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor)
	}
}
export default ServiceUnavailableError
