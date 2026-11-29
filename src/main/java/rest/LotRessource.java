/*
 * Click nbfs://nbhost/SystemFileSystem/Templates/Licenses/license-default.txt to change this license
 * Click nbfs://nbhost/SystemFileSystem/Templates/Classes/Class.java to edit this template
 */
package rest;

import javax.ejb.EJB;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;

import rest.service.LotService;

/**
 *
 * @author Hermann N'ZI
 */

@Path("v1/lot")
@Produces("application/json")
@Consumes("application/json")
public class LotRessource {

    @EJB
    private LotService lotService;

    @GET
    @Path("listlot")
    // methode avec parametre
    public Response getAllLots(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "origine") String origine) {

        return Response.ok()
                .entity(lotService.getAllLots(dtStart, dtEnd, searchValue, origine, start, limit).toString()).build();
    }

    /** Suppression d'un lot depuis l'ecran des lots / peremptions. */
    @DELETE
    @Path("{lotId}")
    public Response supprimerLot(@PathParam("lotId") String lotId) {
        return Response.ok().entity(lotService.supprimerLot(lotId).toString()).build();
    }

    @GET
    @Path("lots")
    // methode sans parametre
    public Response getAll() {

        return Response.ok().entity(lotService.getAllLots().toString()).build();
    }

}
