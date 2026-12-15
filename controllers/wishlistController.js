const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const ApiError = require('../utilities/ApiError');
const User = require("../models/userModel");
const Product = require("../models/productModel");



//@desc     add product to wishlist
//@route    POST /api/v1/wishlist
//@access   Protected/User
const addProductToWishList=asyncHandler(async(req,res,next)=>{
    const { productId } = req.body;
    if(!productId){
        return next(new ApiError('productId is required',400))
    }
    if(!mongoose.Types.ObjectId.isValid(productId)){
        return next(new ApiError('invalid product id',400))
    }
    // only real products may enter a wishlist: a dead id here used to leave broken cards behind
    const product = await Product.findById(productId)
    if(!product){
        return next(new ApiError('there is no product with this id',404))
    }

    // $addToSet => add product id to wishlist array if prductId is not exist in wishlist array
    const user =await User.findByIdAndUpdate(req.user._id,{
        $addToSet:{wishlist:productId}
    },{
        new:true,
        runValidators:true
    })
    res.status(200).json({statuse:"success",message:"Product add successfully to your wishlist",data:user.wishlist})
})

//@desc     remove product from wishlist
//@route    Delete /api/v1/wishlist/:productId
//@access   Protected/User
const removeProductFromWishList=asyncHandler(async(req,res,next)=>{
    // $pull => remove productId from wishlist array if prductId is exists in wishlist array
    const user =await User.findByIdAndUpdate(req.user._id,{
        $pull:{wishlist:req.params.productId}
    },{
        new:true,
        runValidators:true
    })
    res.status(200).json({statuse:"success",message:"Product removed successfully from your wishlist",data:user.wishlist})
})


//@desc     get logged user wishlist
//@route    GET /api/v1/wishlist/
//@access   Protected/User
const getLoggedUserWishlist=asyncHandler(async(req,res,next)=>{
    const user = await User.findById(req.user._id).populate('wishlist')
    res.status(200).json({statuse:"success",results:user.wishlist.length,data:user.wishlist})
})
module.exports = {
    addProductToWishList,
    removeProductFromWishList,
    getLoggedUserWishlist
}
