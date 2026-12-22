using Controlalo.Api;
using Controlalo.Api.Web;
using Microsoft.Azure.Functions.Worker.Builder;
using Microsoft.Extensions.Hosting;

var builder = FunctionsApplication.CreateBuilder(args);

builder.ConfigureFunctionsWebApplication();
builder.Services.AgregarControlalo(builder.Configuration);
builder.UseMiddleware<TuberiaWorker>();

builder.Build().Run();
