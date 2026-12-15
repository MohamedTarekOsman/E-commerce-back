const Order = require("../models/orderModel");
const Cart = require("../models/cartModel");
const Product = require("../models/productModel");
const ApiError = require("../utilities/ApiError");
const factory = require('./handlersFactory');
const asyncHandler = require('express-async-handler');
const User = require('../models/userModel');

// Stripe is only needed for card checkout, so the client is created on first use:
// a missing key must not stop the API (cash orders, catalogue) from booting.
let stripeClient = null;
const getStripe = () => {
    if (!process.env.STRIPE_SECRET) return null;
    if (!stripeClient) stripeClient = require('stripe')(process.env.STRIPE_SECRET);
    return stripeClient;
};

// Stripe refuses relative success/cancel URLs, so both are built from the shop's
// own address. FRONTEND_URL wins; the deployed front end is the fallback.
const frontendBaseUrl = () =>
    (process.env.FRONTEND_URL || process.env.CLIENT_URL || 'https://e-commerce-front-woad-phi.vercel.app').replace(/\/+$/, '');

// Stripe metadata is a flat map of strings, so a shipping address is stored as
// separate keys instead of an object.
const addressToMetadata = (address) => {
    const meta = {};
    if (!address || typeof address !== 'object') return meta;
    ['details', 'phone', 'city', 'postalCode'].forEach((key) => {
        const value = address[key];
        if (value !== undefined && value !== null && String(value).trim() !== '') {
            meta[`ship_${key}`] = String(value).slice(0, 450);
        }
    });
    return meta;
};

const metadataToAddress = (meta) => {
    const address = {};
    ['details', 'phone', 'city', 'postalCode'].forEach((key) => {
        if (meta && meta[`ship_${key}`]) address[key] = meta[`ship_${key}`];
    });
    return Object.keys(address).length ? address : null;
};

// the delivery address Stripe itself collected at checkout, for callers that sent none
const collectedAddress = (session) => {
    const shipping = session.shipping_details
        || (session.collected_information && session.collected_information.shipping_details);
    if (!shipping) return null;
    const line = shipping.address || {};
    const details = [shipping.name, line.line1, line.line2].filter(Boolean).join(', ');
    return {
        details: details || '',
        phone: shipping.phone || (session.customer_details && session.customer_details.phone) || '',
        city: line.city || '',
        postalCode: line.postalCode || '',
    };
};




//@desc     Create cash order
//@route    POST /api/v1/orders/:cartId
//@access   Protected/User
const createCashOrder= asyncHandler(async(req,res,next)=>{
    // app settings
    const taxPrice=0;
    const shippingPrice=0;

    // 1) get cart depend on cartId
    const cart=await Cart.findById(req.params.cartId);
    if(!cart){
        console.log(req.params.cartId)
        return next(new ApiError('there is no cart wirh this id',404));
    }
    // a cart belongs to one user: nobody else may order from it or start a checkout on it
    if(cart.user && cart.user.toString()!==req.user._id.toString()){
        return next(new ApiError('this cart does not belong to you',403));
    }

    // 2) get order price dependent on cart price if(coupon applied)
    const cartPrice=cart.totalPriceAfterDiscount?cart.totalPriceAfterDiscount:cart.totalCartPrice
    const totalOrderPrice=cartPrice+taxPrice+shippingPrice

    // 3) create cash order with default payment method (cash)
    const order =await Order.create({
        user:req.user._id,
        cartItems:cart.cartItems,
        shippingAddress:req.body.shippingAddress,
        totalOrderPrice,
        
    })

    // 4) after create cash order , decrement product quantity , increment product sold
    if (order) {
    const bulkOption=cart.cartItems.map((item)=>({
        updateOne:{
            filter:{_id:item.product},
            update:{$inc :{quantity:-item.quantity, sold: +item.quantity}}
        }
    }))
    await Product.bulkWrite(bulkOption,{})

    // 5) clear cart depend on cartId
    await Cart.findByIdAndDelete(req.params.cartId)
}
    res.status(201).json({status: 'success',data:order})
})


const filterOrderForLoggedUser=asyncHandler(async(req,res,next)=>{
    if(req.user.role=='user'){
        req.filterObj={user:req.user._id}
    }
    next();
})

//@desc     get all orders
//@route    GET /api/v1/orders
//@access   Protected/Admin/Manager
const findAllOrders= factory.getAll(Order);


//@desc     get specific order
//@route    GET /api/v1/orders/:orderId
//@access   Protected/Admin/Manager
const findSpecificOrder=asyncHandler(async(req,res,next)=>{
    const order=await Order.findById(req.params.id);
    if(!order){
        return next(new ApiError(`Document not found for this id : ${req.params.id}`,404));
    }
    // a normal user only sees his own orders; admins and managers see every order
    const orderUserId=order.user && (order.user._id||order.user);
    if(req.user.role==='user' && orderUserId && orderUserId.toString()!==req.user._id.toString()){
        return next(new ApiError('you are not allowed to access this order',403));
    }
    res.status(200).json({data:order})
})



//@desc     update order paid status to paid
//@route    POST /api/v1/orders/:orderId/pay
//@access   Protected/Admin/Manager
const updateOrderToPaid= asyncHandler(async(req,res,next)=>{
    const order= await Order.findById(req.params.id);
    if(!order) {
        return next(
            new ApiError('there is no order for this id',404)
        );
    }
    order.isPaid=true;
    order.paidAt=Date.now();

    const updatedOrder =await order.save();
    res.status(200).json({status:"success",data:updatedOrder});
})

//@desc     update order delivered status to paid
//@route    POST /api/v1/orders/:orderId/deliver
//@access   Protected/Admin/Manager
const updateOrderToDelivered= asyncHandler(async(req,res,next)=>{
    const order= await Order.findById(req.params.id);
    if(!order) {
        return next(
            new ApiError('there is no order for this id',404)
        );
    }
    order.isDelivered=true;
    order.deliveredAt=Date.now();

    const updatedOrder =await order.save();
    res.status(200).json({status:"success",data:updatedOrder});
})


//@desc     get checkout session from stripe and send it as a response
//@route    GET /api/v1/orders/checkout-session/:cartId
//@access   Protected/User
const chekoutSession=asyncHandler(async(req,res,next)=>{
    // app settings
    const taxPrice=0;
    const shippingPrice=0;

    // 1) get cart depend on cartId
    const cart=await Cart.findById(req.params.cartId);
    if(!cart){
        console.log(req.params.cartId)
        return next(new ApiError('there is no cart wirh this id',404));
    }
    // a cart belongs to one user: nobody else may order from it or start a checkout on it
    if(cart.user && cart.user.toString()!==req.user._id.toString()){
        return next(new ApiError('this cart does not belong to you',403));
    }

    // 2) get order price dependent on cart price if(coupon applied)
    const cartPrice=cart.totalPriceAfterDiscount?cart.totalPriceAfterDiscount:cart.totalCartPrice
    // totalPriceAfterDiscount is stored as a string, so add as numbers
    const totalOrderPrice=Number(cartPrice)+taxPrice+shippingPrice

    const stripe=getStripe();
    if(!stripe){
        return next(new ApiError('card payments are not configured on this server',503));
    }

    // 3) create stripe checkout session
    const session = await stripe.checkout.sessions.create({
        line_items: [{
            price_data: {
            currency: 'egp',
            product_data: {
                name: req.user.name,
            },
            unit_amount: Math.round(totalOrderPrice * 100),
          },
          quantity: 1,
        }],
        mode: 'payment',
        success_url: `${frontendBaseUrl()}/user/allorders?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${frontendBaseUrl()}/order/paymethoud`,
        customer_email: req.user.email,
        client_reference_id: req.params.cartId,
        // the shop's own checkout page does not send an address, so Stripe collects it
        shipping_address_collection: { allowed_countries: ['EG'] },
        // a delivery needs a phone number, the same way a cash order carries one
        phone_number_collection: { enabled: true },
        metadata: {
            user_id: String(req.user._id),
            cart_id: String(cart._id),
            ...addressToMetadata(req.body && req.body.shippingAddress),
        },
      });
      

    // 4)send session to response
    res.status(200).json({status:'success',session})
})




const createCardOrder = async (session) => {
  const cartId = session.client_reference_id;
  const meta = session.metadata || {};
  const oderPrice = (session.amount_total || 0) / 100;

  if (!cartId) {
    console.error('card order: the session has no cart reference', session.id);
    return null;
  }
  // Stripe retries a webhook, so one paid session must never become two orders
  const alreadyCreated = await Order.findOne({ stripeSessionId: session.id });
  if (alreadyCreated) return alreadyCreated;

  const cart = await Cart.findById(cartId);
  if (!cart) {
    console.error('card order: the cart no longer exists', cartId);
    return null;
  }
  const user = meta.user_id
    ? await User.findById(meta.user_id)
    : await User.findOne({ email: session.customer_email });
  if (!user) {
    console.error('card order: no user for this session', session.id);
    return null;
  }

  const shippingAddress = metadataToAddress(meta) || collectedAddress(session) || {};

  // 3) Create order with default paymentMethodType card
  const order = await Order.create({
    user: user._id,
    cartItems: cart.cartItems,
    shippingAddress,
    totalOrderPrice: oderPrice,
    isPaid: true,
    paidAt: Date.now(),
    paymentMethodType: 'card',
    stripeSessionId: session.id,
  });

  // 4) After creating order, decrement product quantity, increment product sold
  if (order) {
    const bulkOption = cart.cartItems.map((item) => ({
      updateOne: {
        filter: { _id: item.product },
        update: { $inc: { quantity: -item.quantity, sold: +item.quantity } },
      },
    }));
    await Product.bulkWrite(bulkOption, {});

    // 5) Clear cart depend on cartId
    await Cart.findByIdAndDelete(cartId);
  }
};


//@desc     this will run when stripe payment success paid
//@route    POST /webhook-checkout
//@access   Protected/User
const webhookCheckout=asyncHandler(async(req, res, next) => {
  const sig = req.headers['stripe-signature'];
  // STRIPE_WEBHOOK_SECRET is the documented name; the old misspelling is still
  // read so an existing Render setting keeps working until it is renamed.
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_WBHOOK_SECRET;
  const stripe = getStripe();
  let event;

  if (!stripe || !webhookSecret) {
    console.error('stripe webhook: missing STRIPE_SECRET or STRIPE_WEBHOOK_SECRET');
    return res.status(500).send('Webhook is not configured');
  }

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      webhookSecret
    );
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  

  if (event.type === 'checkout.session.completed') {
    //  Create order; a failure here must not turn into an unhandled rejection
    try {
      await createCardOrder(event.data.object);
    } catch (err) {
      console.error('card order could not be created:', err && err.message);
    }
  }

  res.status(200).json({ received: true });
})


module.exports = {
    createCashOrder,
    findAllOrders,
    filterOrderForLoggedUser,
    findSpecificOrder,
    updateOrderToPaid,
    updateOrderToDelivered,
    chekoutSession,
    webhookCheckout,
    createCardOrder
}
