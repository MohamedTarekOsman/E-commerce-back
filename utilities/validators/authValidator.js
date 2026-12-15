const Joi = require('joi');

// Validation failures answer with one shape the frontend can always read:
// { status: 'fail', message: <first readable message>, errors: [...] }

const fail = (res, details) => res.status(400).json({
    status: 'fail',
    message: (details && details[0] && details[0].message) || 'invalid request',
    errors: details || [],
});

const signUpValidator=(req, res, next)=> {
    const schema = Joi.object({
        name:Joi.string().min(3).max(32).required().messages({
            'string.base': 'name must be a string.',
            'string.min': 'name must be at least 3 characters long.',
            'string.max': 'name cannot exceed 32 characters.',
            'any.required': 'name is required.',
            }),
        email:Joi.string().email().required().messages({
            'string.email': 'email must be a valid email address.',
            'string.empty': 'email is required.',
            'any.required': 'email is required.',
            }),
        password:Joi.string().required().min(8).messages({
            'string.min': 'password must be at least 8 characters long.',
            'string.empty': 'password is required.',
            'any.required': 'password is required.',
        }),
        phone:Joi.string().min(11).required().messages({
            'any.required': 'phone is required.',
            'string.min': 'phone must be at least 11 digits long.',
        })
    })
    const options = {
      abortEarly: false, // include all errors
      allowUnknown: true, // ignore unknown props
      stripUnknown: true, // remove unknown props
    }
    const result = schema.validate(req.body, options)
    if (result.error) {
        return fail(res, result.error.details)
    }
    // the confirmation check is a validation failure, not a server error
    if (req.body.passwordConfirm !== undefined && req.body.password !== req.body.passwordConfirm) {
        return fail(res, [{ message: 'password and password confirmation do not match', path: ['passwordConfirm'] }])
    }
    next()
}

const logInValidator=(req, res, next)=> {
    const schema = Joi.object({
        email:Joi.string().email().required().messages({
            'string.email': 'email must be a valid email address.',
            'string.empty': 'email is required.',
            'any.required': 'email is required.',
            }),
        password:Joi.string().required().min(8).messages({
            'string.min': 'password must be at least 8 characters long.',
            'string.empty': 'password is required.',
            'any.required': 'password is required.',
        }),
    })
    const options = {
      abortEarly: false, // include all errors
      allowUnknown: true, // ignore unknown props
      stripUnknown: true, // remove unknown props
    }
    const result = schema.validate(req.body, options)
    if (result.error) {
        return fail(res, result.error.details)
    }
    next()
}
module.exports ={
    signUpValidator,
    logInValidator
}
