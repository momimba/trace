// Clock.unix_timestamp is a whole second. The ER read occurred between
// sending and receiving the RPC, so it bounds the skew instead of pinning
// it to an arbitrary half-second. Only dispatch when the lower bound is
// past the deadline. ER remembers a signature even if it arrived too early.
export class ERClock {
  lower=0
  upper=0
  last=0
  observe(second,sent,received=Date.now()){
    if(!Number.isSafeInteger(second)||second<=0||received<sent||received-sent>1800)return
    const lo=second*1000-received,hi=second*1000+1000-sent
    if(!this.last||received-this.last>30000||lo>this.upper||hi<this.lower){
      this.lower=lo
      this.upper=hi
    }else{
      this.lower=Math.max(lo,this.lower)
      this.upper=Math.min(hi,this.upper)
    }
    this.last=received
  }
  now(){return Date.now()+(this.lower+this.upper)/2}
  until(targetMs){return targetMs-Date.now()-this.lower}
}
