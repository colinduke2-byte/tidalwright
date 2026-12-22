// thread CPU clock for node (N-API declared by hand)
#include <time.h>
#include <stddef.h>
#include <stdint.h>
typedef struct napi_env__* napi_env; typedef struct napi_value__* napi_value; typedef struct napi_callback_info__* napi_callback_info; typedef int napi_status;
typedef napi_value (*napi_callback)(napi_env, napi_callback_info);
extern napi_status napi_create_double(napi_env, double, napi_value*);
extern napi_status napi_create_function(napi_env, const char*, size_t, napi_callback, void*, napi_value*);
static napi_value now(napi_env e, napi_callback_info i) { struct timespec t; clock_gettime(CLOCK_THREAD_CPUTIME_ID, &t); napi_value v; napi_create_double(e, t.tv_sec * 1e3 + t.tv_nsec / 1e6, &v); return v; }
__attribute__((visibility("default"))) napi_value napi_register_module_v1(napi_env e, napi_value x) { napi_value f; napi_create_function(e, "now", (size_t)-1, now, 0, &f); return f; }
